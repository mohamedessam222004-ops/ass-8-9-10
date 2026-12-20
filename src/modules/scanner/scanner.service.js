import crypto from "node:crypto";
import { sequelize } from "../../db/connection.db.js";
import { offlinescanmodel, scannerdevicemodel } from "../../db/model/index.js";
import { BadRequestExeption, NotfoundExeption, unauthorizedExeption } from "../../common/exceptions/error.exceptions.js";
import { isUuid } from "../../common/utils/validators.js";
import {
    ENC_KEY,
    OFFLINE_BUNDLE_HOURS,
    OFFLINE_MAX_SYNC_AGE_HOURS,
    SCANNER_ANY_STATION,
    TICKET_CHECKIN_EARLY_MINUTES,
    TICKET_CHECKIN_LATE_MINUTES
} from "../config.js";
import { loadNetwork } from "../journey/network.js";
import { buildGateToken, buildLegacyPassPayload, isPassPayload, parsePassPayload } from "../journey/pass.crypto.js";
import { scanPass } from "../journey/pass.service.js";
import { buildQrPayload, parseQrPayload } from "../ticket/qr.crypto.js";
import { scanTicket } from "../ticket/ticket.service.js";
import { raiseFlag } from "../admin/fraud.service.js";

// =====================================================================
// أجهزة المسح + التحقق أوفلاين (FR-09 / NFR-06)
//
//  1) الأدمن بيسجل الجهاز (محطة + بوابة) وبياخد مفتاح مرة واحدة: x-scanner-key: <deviceId>.<secret>
//  2) أونلاين: الجهاز بيبعت المسح لـ POST /scanner/scan (نفس قواعد المسح العادية)
//  3) قبل ما النت يقطع: GET /scanner/offline-bundle = قايمة موقّعة (Ed25519) بكل التذاكر والـ passes الصالحة
//     لـ OFFLINE_BUNDLE_HOURS ساعة. القايمة فيها sha256 للـ QR بس (مش الـ QR نفسه)، فمحدش يقدر يطلع منها QR صالح.
//     الجهاز بيتأكد من التوقيع بالمفتاح العام (GET /scanner/public-key)، وبيقارن sha256 للـ QR الممسوح.
//     QR الرحلة الجديد = لينك فيه ITS3.<توكن متشفّر>: الجهاز بياخد الجزء من "ITS3." لآخره ويعمله sha256.
//  3b) GET /scanner/revoked?since=<وقت> = الحجوزات اللي اتلغت (sha256 بتاعها) عشان الجهاز يرفضها فوراً حتى لو أوفلاين بالـ bundle القديم.
//  4) لما النت يرجع: POST /scanner/sync بكل المسحات (بوقتها الحقيقي). السيرفر بيطبّقها بالترتيب بنفس القواعد،
//     ولو مسحة اتقبلت أوفلاين وطلعت مستخدمة في مكان تاني = علامة تلاعب offline_conflict للأدمن.
// =====================================================================

const HOUR = 3600 * 1000;
const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");

// ---------------------------------------------------------------- مفتاح التوقيع (ثابت، مشتق من ENC_KEY)
const ED25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");
let keys = null;
const signingKeys = () => {
    if (keys) return keys;
    if (!ENC_KEY) throw new Error("ENC_KEY is required to sign offline bundles");
    const seed = crypto.createHash("sha256").update(`${ENC_KEY}:offline-bundle-ed25519`).digest();
    const privateKey = crypto.createPrivateKey({ key: Buffer.concat([ED25519_PKCS8_PREFIX, seed]), format: "der", type: "pkcs8" });
    const publicKey = crypto.createPublicKey(privateKey);
    const publicPem = publicKey.export({ type: "spki", format: "pem" });
    keys = { privateKey, publicPem, keyId: sha256(publicPem).slice(0, 16) };
    return keys;
};

export const getPublicKey = () => {
    const { publicPem, keyId } = signingKeys();
    return { algorithm: "Ed25519", keyId, publicKey: publicPem };
};

// ---------------------------------------------------------------- الأجهزة (أدمن)
const newSecret = () => crypto.randomBytes(24).toString("base64url");

const deviceView = (d) => ({
    id: d.id, name: d.name, stationId: d.stationId === null ? null : Number(d.stationId), gate: d.gate,
    isActive: d.isActive, lastSeenAt: d.lastSeenAt, lastSyncAt: d.lastSyncAt, createdAt: d.createdAt
});

const validateDevice = async (body, { partial = false } = {}) => {
    const out = {};
    const { name, stationId, gate, isActive } = body ?? {};
    if (name !== undefined || !partial) {
        if (typeof name !== "string" || !name.trim() || name.length > 80) throw BadRequestExeption("name is required (up to 80 characters)");
        out.name = name.trim();
    }
    if (stationId !== undefined) {
        if (stationId === null) out.stationId = null;
        else {
            const network = await loadNetwork();
            if (!network.stations.has(Number(stationId))) throw BadRequestExeption("stationId is not a known station");
            out.stationId = Number(stationId);
        }
    }
    if (gate !== undefined) {
        if (!["entry", "exit", "both"].includes(gate)) throw BadRequestExeption("gate must be entry, exit or both");
        out.gate = gate;
    }
    if (isActive !== undefined) {
        if (typeof isActive !== "boolean") throw BadRequestExeption("isActive must be true or false");
        out.isActive = isActive;
    }
    return out;
};

export const registerScanner = async (admin, body) => {
    const data = await validateDevice(body);
    const secret = newSecret();
    const device = await scannerdevicemodel.create({ ...data, keyHash: sha256(secret), createdBy: admin.id });
    // المفتاح بيظهر مرة واحدة بس
    return { device: deviceView(device), apiKey: `${device.id}.${secret}`, note: "Store this key on the device now; it is not shown again" };
};

export const listScanners = async () => ({
    devices: (await scannerdevicemodel.findAll({ order: [["createdAt", "DESC"]] })).map(deviceView)
});

const findDevice = async (id) => {
    if (!isUuid(id)) throw BadRequestExeption("invalid scanner id");
    const device = await scannerdevicemodel.findByPk(id);
    if (!device) throw NotfoundExeption("Scanner not found");
    return device;
};

export const updateScanner = async (id, body) => {
    const device = await findDevice(id);
    const data = await validateDevice(body, { partial: true });
    if (!Object.keys(data).length) throw BadRequestExeption("Nothing to update");
    await device.update(data);
    return deviceView(device);
};

export const rotateScannerKey = async (id) => {
    const device = await findDevice(id);
    const secret = newSecret();
    await device.update({ keyHash: sha256(secret) });
    return { device: deviceView(device), apiKey: `${device.id}.${secret}` };
};

// ---------------------------------------------------------------- مصادقة الجهاز
export const authenticateScanner = async (header) => {
    const [id, secret] = String(header ?? "").split(".");
    if (!isUuid(id) || !secret) unauthorizedExeption("Scanner key is missing or invalid (x-scanner-key)");
    const device = await scannerdevicemodel.findByPk(id);
    const expected = Buffer.from(device?.keyHash ?? "0".repeat(64));
    const received = Buffer.from(sha256(secret));
    if (!device || !crypto.timingSafeEqual(expected, received)) unauthorizedExeption("Scanner key is invalid");
    if (!device.isActive) unauthorizedExeption("This scanner is disabled");
    device.lastSeenAt = new Date();
    await device.save({ fields: ["lastSeenAt"] });
    return device;
};

export const scannerAuth = () => async (req, res, next) => {
    req.scanner = await authenticateScanner(req.get("x-scanner-key"));
    next();
};

// المسح بيتسجل باسم الأدمن اللي سجّل الجهاز (scannedBy)
const actorOf = (device) => ({ id: device.createdBy });

const gateFor = (device, gate) => {
    if (SCANNER_ANY_STATION) return "auto";
    // "auto": السيرفر يحدد دخول ولا خروج من حالة التذكرة (لازم الجهاز يكون both)
    if (gate === "auto") {
        if (device.gate !== "both") throw BadRequestExeption(`This scanner is an ${device.gate} gate (auto needs a "both" gate)`);
        return "auto";
    }
    const g = gate ?? (device.gate === "both" ? undefined : device.gate);
    if (!["entry", "exit"].includes(g)) throw BadRequestExeption("gate must be entry or exit");
    if (device.gate !== "both" && device.gate !== g) throw BadRequestExeption(`This scanner is an ${device.gate} gate`);
    return g;
};

// الراكب جوه (دخل ومخرجش)؟ يبقى المسح ده خروج، غير كده دخول
const autoGateOf = async (payload) => {
    const select = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });
    if (isPassPayload(payload)) {
        const parsed = parsePassPayload(payload);
        if (!parsed) return "entry";
        const [row] = await select(
            `SELECT 1 AS inside FROM journey_pass_legs WHERE "passId" = :id AND "enteredAt" IS NOT NULL AND "exitedAt" IS NULL LIMIT 1`,
            { id: parsed.passId }
        );
        return row ? "exit" : "entry";
    }
    const parsed = parseQrPayload(payload);
    if (!parsed) return "entry";
    const [row] = await select(`SELECT status FROM tickets WHERE id = :id`, { id: parsed.ticketId });
    return row?.status === "entered" ? "exit" : "entry";
};

// ---------------------------------------------------------------- مسح أونلاين من الجهاز
// جهاز من غير محطة (stationId = null) بيقبل أي محطة: السيرفر بيتأكد بس إن التذكرة موجودة ومدفوعة وصالحة ومش مستخدمة
export const scanFromDevice = async (device, body = {}, { at } = {}) => {
    const { payload } = body ?? {};
    if (typeof payload !== "string" || !payload.trim()) throw BadRequestExeption("payload is required");
    let gate = gateFor(device, body.gate);
    if (gate === "auto") gate = await autoGateOf(payload);
    if (isPassPayload(payload)) {
        return { kind: "journey_pass", open: true, ...(await scanPass(actorOf(device), { payload, gate, ...(!SCANNER_ANY_STATION && device.stationId !== null && { stationId: Number(device.stationId) }) }, { at })) };
    }
    return { kind: "ticket", open: true, gate, ...(await scanTicket(actorOf(device), { payload, gate }, { at })) };
};

// ---------------------------------------------------------------- الـ bundle الأوفلاين
export const offlineBundle = async (device, query = {}) => {
    const hours = Math.min(Math.max(parseInt(query.hours) || OFFLINE_BUNDLE_HOURS, 1), OFFLINE_BUNDLE_HOURS);
    const now = new Date();
    const until = new Date(now.getTime() + hours * HOUR);
    const select = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });

    const [passes, legs, tickets] = await Promise.all([
        select(`SELECT p.id, p.nonce, p."validFrom", p."validUntil", p."enteredAt"
                  FROM journey_passes p JOIN bookings b ON b.id = p."bookingId"
                 WHERE p.status = 'active' AND b.status = 'confirmed' AND p."validUntil" > :now AND p."validFrom" < :until`, { now, until }),
        select(`SELECT l."passId", l.position, l."enteredAt", l."exitedAt", st."boardStationId", st."boardName", st."alightStationId", st."alightName"
                  FROM journey_pass_legs l
                  JOIN journey_passes p ON p.id = l."passId"
                  LEFT JOIN booking_segment_stops st ON st."bookingSegmentId" = l."bookingSegmentId"
                 WHERE p.status = 'active' AND p."validUntil" > :now AND p."validFrom" < :until
                 ORDER BY l."passId", l.position`, { now, until }),
        // trips.start_time متخزن بتوقيت القاهرة من غير timezone: المقارنة بـ JS Date متحوّل لـ timestamp
        select(`SELECT t.id, q.nonce, t.status, tr.start_time AS "startTime"
                  FROM tickets t
                  JOIN ticket_qr_codes q ON q."ticketId" = t.id
                  JOIN booking_segments s ON s.id = t."bookingSegmentId"
                  JOIN bookings b ON b.id = s."bookingId" AND b.status = 'confirmed'
                  JOIN trips tr ON tr.id = s."tripId"
                  LEFT JOIN journey_pass_legs jl ON jl."bookingSegmentId" = s.id
                 WHERE t.status IN ('issued', 'entered') AND jl.id IS NULL
                   AND tr.start_time BETWEEN (:fromStart)::timestamp AND (:toStart)::timestamp`,
            { fromStart: new Date(now.getTime() - TICKET_CHECKIN_LATE_MINUTES * 60000), toStart: new Date(until.getTime() + TICKET_CHECKIN_EARLY_MINUTES * 60000) })
    ]);

    const legsByPass = new Map();
    for (const l of legs) {
        if (!legsByPass.has(l.passId)) legsByPass.set(l.passId, []);
        legsByPass.get(l.passId).push({
            position: l.position,
            board: { stationId: Number(l.boardStationId), name: l.boardName },
            alight: { stationId: Number(l.alightStationId), name: l.alightName },
            state: l.exitedAt ? "done" : l.enteredAt ? "inside" : "waiting"
        });
    }

    const entries = [
        ...passes.map((p) => ({
            kind: "journey_pass",
            qrHash: sha256(buildGateToken(p.id, p.nonce)),
            // QR اتحفظ قبل التحديث (ITS2) لسه مقبول
            legacyQrHash: sha256(buildLegacyPassPayload(p.id, p.nonce)),
            validFrom: p.validFrom,
            validUntil: p.validUntil,
            entered: Boolean(p.enteredAt),
            legs: legsByPass.get(p.id) ?? []
        })),
        ...tickets.map((t) => {
            const start = new Date(t.startTime);
            return {
                kind: "ticket",
                qrHash: sha256(buildQrPayload(t.id, t.nonce)),
                validFrom: new Date(start.getTime() - TICKET_CHECKIN_EARLY_MINUTES * 60000),
                validUntil: new Date(start.getTime() + TICKET_CHECKIN_LATE_MINUTES * 60000),
                state: t.status
            };
        })
    ];

    const { privateKey, keyId } = signingKeys();
    const content = JSON.stringify({
        version: 1,
        deviceId: device.id,
        stationId: device.stationId === null ? null : Number(device.stationId),
        gate: device.gate,
        generatedAt: now,
        validUntil: until,
        hashAlgorithm: "sha256(gate token): for a journey QR link the text from 'ITS3.' to the end, otherwise the whole QR text",
        entries
    });
    return {
        algorithm: "Ed25519",
        keyId,
        // الجهاز بيتحقق من التوقيع على content زي ما هو (string)، وبعدين يعمل JSON.parse
        content,
        signature: crypto.sign(null, Buffer.from(content), privateKey).toString("base64"),
        counts: { journeyPasses: passes.length, tickets: tickets.length },
        rules: [
            "If the scanned text contains 'ITS3.', take it from 'ITS3.' to the end (a journey QR is a link with the token after #); otherwise use the whole text",
            "sha256 that text and look it up in entries (qrHash, or legacyQrHash for older ITS2 QR codes)",
            "Call GET /scanner/revoked?since=<last check> every minute while online and drop the hashes it returns (cancelled bookings)",
            "Accept entry only between validFrom and validUntil (a journey pass that was already entered stays valid until its exit)",
            "A journey pass is scanned twice only: one entry at the first station and one exit at the final station. Changing lines in between needs no scan, and the exit ends the whole journey",
            "Keep a local list of what you accepted so the same QR is not accepted twice at this device",
            "Upload every scan with POST /scanner/sync as soon as the network is back"
        ]
    };
};

// ---------------------------------------------------------------- الحجوزات اللي اتلغت (عشان الأجهزة الأوفلاين ترفضها فوراً)
export const revokedSince = async (device, query = {}) => {
    const fallback = new Date(Date.now() - OFFLINE_BUNDLE_HOURS * HOUR);
    let since = query.since ? new Date(query.since) : fallback;
    if (Number.isNaN(since.getTime())) throw BadRequestExeption("since must be a valid date-time");
    if (since < fallback) since = fallback;
    const now = new Date();
    const rows = await sequelize.query(
        `SELECT p.id, p.nonce, p."updatedAt" FROM journey_passes p
          WHERE p.status = 'cancelled' AND p."updatedAt" >= :since AND p."validUntil" > :now
          ORDER BY p."updatedAt" ASC LIMIT 5000`,
        { replacements: { since, now }, type: sequelize.QueryTypes.SELECT }
    );
    return {
        checkedAt: now,
        revoked: rows.map((p) => ({ qrHash: sha256(buildGateToken(p.id, p.nonce)), legacyQrHash: sha256(buildLegacyPassPayload(p.id, p.nonce)), cancelledAt: p.updatedAt })),
        next: "Call again with since=checkedAt"
    };
};

// ---------------------------------------------------------------- المزامنة بعد رجوع النت
const CONFLICT_REASONS = new Set(["already_used", "already_entered", "already_inside", "already_completed", "not_valid", "not_paid", "invalid_qr"]);

const ownerOfPayload = async (payload) => {
    const select = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });
    if (isPassPayload(payload)) {
        const parsed = parsePassPayload(payload);
        if (!parsed) return null;
        const [row] = await select(`SELECT pa."userId" FROM journey_passes p JOIN bookings b ON b.id = p."bookingId" JOIN passengers pa ON pa.id = b."passengerId" WHERE p.id = :id`, { id: parsed.passId });
        return row?.userId ?? null;
    }
    const parsed = parseQrPayload(payload);
    if (!parsed) return null;
    const [row] = await select(`SELECT pa."userId" FROM tickets t JOIN booking_segments s ON s.id = t."bookingSegmentId" JOIN bookings b ON b.id = s."bookingId" JOIN passengers pa ON pa.id = b."passengerId" WHERE t.id = :id`, { id: parsed.ticketId });
    return row?.userId ?? null;
};

export const syncOfflineScans = async (device, body = {}) => {
    const scans = body?.scans;
    if (!Array.isArray(scans) || !scans.length) throw BadRequestExeption("scans must be a non-empty array");
    if (scans.length > 500) throw BadRequestExeption("Send at most 500 scans per request");

    const now = Date.now();
    const items = scans.map((s, i) => {
        if (!s || typeof s !== "object") throw BadRequestExeption(`scans[${i}] is invalid`);
        if (!isUuid(s.id)) throw BadRequestExeption(`scans[${i}].id must be a UUID generated by the device`);
        if (typeof s.payload !== "string" || !s.payload.trim() || s.payload.length > 300) throw BadRequestExeption(`scans[${i}].payload is required`);
        const at = new Date(s.scannedAt);
        if (Number.isNaN(at.getTime())) throw BadRequestExeption(`scans[${i}].scannedAt must be a valid date-time`);
        if (at.getTime() > now + 2 * 60000) throw BadRequestExeption(`scans[${i}].scannedAt is in the future`);
        if (s.offlineResult !== undefined && !["accepted", "rejected"].includes(s.offlineResult)) throw BadRequestExeption(`scans[${i}].offlineResult must be accepted or rejected`);
        return { ...s, id: s.id.toLowerCase(), at, gate: gateFor(device, s.gate) };
    });
    // لازم تتطبق بترتيب الوقت (دخول قبل خروج)
    items.sort((a, b) => a.at - b.at);

    const results = [];
    for (const s of items) {
        const done = await offlinescanmodel.findByPk(s.id);
        if (done) {
            results.push({ id: s.id, result: done.result, reason: done.reason, conflict: done.conflict, duplicate: true });
            continue;
        }
        let result = "accepted";
        let reason = s.gate === "exit" ? "exited" : "entered";
        let kind = isPassPayload(s.payload) ? "journey_pass" : "ticket";
        const tooOld = now - s.at.getTime() > OFFLINE_MAX_SYNC_AGE_HOURS * HOUR;
        if (tooOld) {
            result = "rejected";
            reason = "sync_too_late";
        } else {
            try {
                const scanned = await scanFromDevice(device, { payload: s.payload, gate: s.gate }, { at: s.at });
                kind = scanned.kind;
            } catch (error) {
                if (!error.cause?.status || error.cause.status >= 500) throw error;
                result = "rejected";
                reason = error.cause.reason ?? error.cause.isses?.reason ?? (error.cause.status === 400 ? "invalid_qr" : "rejected");
            }
        }
        const conflict = s.offlineResult === "accepted" && result === "rejected" && (CONFLICT_REASONS.has(reason) || reason === "sync_too_late");
        await offlinescanmodel.create({ id: s.id, deviceId: device.id, kind, gate: s.gate, scannedAt: s.at, offlineResult: s.offlineResult ?? null, result, reason, conflict });
        if (conflict) {
            await raiseFlag({
                userId: await ownerOfPayload(s.payload),
                rule: "offline_conflict",
                severity: "high",
                score: 90,
                details: { description: "A QR accepted by an offline scanner was rejected when synced", deviceId: device.id, deviceName: device.name, scannedAt: s.at, gate: s.gate, reason },
                dedupeKey: `offline_conflict:${s.id}`
            });
        }
        results.push({ id: s.id, result, reason, conflict });
    }

    device.lastSyncAt = new Date();
    await device.save({ fields: ["lastSyncAt"] });
    return {
        received: items.length,
        accepted: results.filter((r) => r.result === "accepted").length,
        rejected: results.filter((r) => r.result === "rejected").length,
        conflicts: results.filter((r) => r.conflict).length,
        results
    };
};
