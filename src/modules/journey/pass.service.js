import QRCode from "qrcode";
import { Op } from "sequelize";
import { sequelize } from "../../db/connection.db.js";
import {
    bookingmodel,
    bookingsegmentmodel,
    bookingsegmentstopmodel,
    bookingstatushistorymodel,
    journeypasslegmodel,
    journeypassmodel,
    journeypassscanmodel,
    passengermodel,
    routemodel,
    stationmodel,
    ticketmodel,
    usermodel
} from "../../db/model/index.js";
import { BookingStatusEnum, RoleEnum, TicketStatusEnum } from "../../common/enum/index.js";
import { BadRequestExeption, conflictExeption, NotfoundExeption } from "../../common/exceptions/error.exceptions.js";
import { isUuid } from "../../common/utils/validators.js";
import { JOURNEY_PASS_EARLY_MINUTES, JOURNEY_PASS_EXTRA_MINUTES, TRANSFER_WALK_METERS } from "../config.js";
import { loadNetwork, haversine } from "./network.js";
import { buildPassPayload, newNonce, parsePassPayload } from "./pass.crypto.js";
import { railInfoFor } from "../rail/rail.service.js";

const MIN = 60000;
const isAdmin = (user) => user.role >= RoleEnum.ADMIN;

export const issueJourneyPassInTransaction = async ({ bookingId, segments, transaction }) => {
    const stops = await bookingsegmentstopmodel.findAll({
        where: { bookingSegmentId: segments.map((s) => s.id) },
        transaction
    });
    if (!stops.length) return null;

    const byId = new Map(stops.map((s) => [s.bookingSegmentId, s]));
    const ordered = segments.filter((s) => byId.has(s.id));
    const first = byId.get(ordered[0].id);
    const last = byId.get(ordered[ordered.length - 1].id);

    const pass = await journeypassmodel.create(
        {
            bookingId,
            nonce: newNonce(),
            validFrom: new Date(first.plannedBoardAt.getTime() - JOURNEY_PASS_EARLY_MINUTES * MIN),
            plannedEnd: last.plannedAlightAt,
            validUntil: new Date(last.plannedAlightAt.getTime() + JOURNEY_PASS_EXTRA_MINUTES * MIN)
        },
        { transaction }
    );
    await journeypasslegmodel.bulkCreate(
        ordered.map((s, i) => ({ passId: pass.id, bookingSegmentId: s.id, position: i + 1 })),
        { transaction }
    );
    return pass;
};

const expireStalePasses = async (where = {}) => {
    await journeypassmodel.update(
        { status: "expired" },
        { where: { ...where, status: "active", enteredAt: null, validUntil: { [Op.lt]: new Date() } } }
    );
};

const syncCancelled = async (pass) => {
    if (pass.status !== "active") return pass;
    const booking = await bookingmodel.findByPk(pass.bookingId, { attributes: ["status"] });
    if (booking && booking.status === BookingStatusEnum.CANCELLED) {
        pass.status = "cancelled";
        await pass.save();
    }
    return pass;
};

const loadDetails = async (pass) => {
    const legs = await journeypasslegmodel.findAll({ where: { passId: pass.id }, order: [["position", "ASC"]] });
    const stops = await bookingsegmentstopmodel.findAll({ where: { bookingSegmentId: legs.map((l) => l.bookingSegmentId) } });
    const stopBySeg = new Map(stops.map((s) => [s.bookingSegmentId, s]));
    const segments = await bookingsegmentmodel.findAll({ where: { id: legs.map((l) => l.bookingSegmentId) } });
    const segById = new Map(segments.map((s) => [s.id, s]));
    // نوع وسيلة المواصلات لكل رجل: من محطة الركوب (Metro / Monorail / LRT / ENR / HSR / BRT)، ولو مش موجودة من الخط
    const stations = await stationmodel
        .findAll({ where: { id: [...new Set(stops.map((s) => s.boardStationId).filter((x) => x != null))] }, attributes: ["id", "mode"], raw: true })
        .catch(() => []);
    const modeByStation = new Map(stations.map((s) => [String(s.id), String(s.mode).toLowerCase()]));
    const routes = await routemodel
        .findAll({ where: { id: [...new Set(segments.map((s) => s.routeId).filter((x) => x != null))] }, attributes: ["id", "transportType"], raw: true })
        .catch(() => []);
    const typeByRoute = new Map(routes.map((r) => [r.id, String(r.transportType).toLowerCase()]));

    const now = Date.now();
    const insideLeg = legs.find((l) => l.enteredAt && !l.exitedAt);
    return {
        id: pass.id,
        bookingId: pass.bookingId,
        status: pass.status,
        validFrom: pass.validFrom,
        plannedEnd: pass.plannedEnd,
        validUntil: pass.validUntil,
        enteredAt: pass.enteredAt,
        completedAt: pass.completedAt,
        inside: Boolean(insideLeg),
        validNow: pass.status === "active" && (Boolean(pass.enteredAt) || (now >= pass.validFrom && now <= pass.validUntil)),
        rule: `Scan once at the entry gate of the first station and once at the exit gate of the final station: no scan when you change lines. Valid from ${JOURNEY_PASS_EARLY_MINUTES} min before the first leg until ${JOURNEY_PASS_EXTRA_MINUTES} min after the last arrival. After the entry it stays valid until you exit.`,
        legs: legs.map((l) => {
            const stop = stopBySeg.get(l.bookingSegmentId);
            const seg = segById.get(l.bookingSegmentId);
            return {
                position: l.position,
                tripId: seg?.tripId,
                mode: modeByStation.get(String(stop?.boardStationId)) ?? typeByRoute.get(seg?.routeId) ?? null,
                seatNumber: seg?.seatNumber,
                from: { id: stop?.boardStationId, name: stop?.boardName },
                to: { id: stop?.alightStationId, name: stop?.alightName },
                plannedBoardAt: stop?.plannedBoardAt,
                plannedAlightAt: stop?.plannedAlightAt,
                enteredAt: l.enteredAt,
                exitedAt: l.exitedAt,
                state: l.exitedAt ? "done" : l.enteredAt ? "inside" : "waiting"
            };
        })
    };
};

const assertOwner = async (user, bookingId) => {
    if (isAdmin(user)) return;
    const passenger = await passengermodel.findOne({ where: { userId: user.id } });
    const booking = await bookingmodel.findByPk(bookingId, { attributes: ["passengerId"] });
    if (!passenger || !booking || booking.passengerId !== passenger.id) throw NotfoundExeption("Journey pass not found");
};

export const getPassByBooking = async (user, bookingId, { format } = {}) => {
    if (!isUuid(bookingId)) throw BadRequestExeption("invalid booking id");
    await assertOwner(user, bookingId);
    await expireStalePasses({ bookingId });

    const pass = await journeypassmodel.findOne({ where: { bookingId } });
    if (!pass) {
        const booking = await bookingmodel.findByPk(bookingId, { attributes: ["status"] });
        if (booking?.status === BookingStatusEnum.PENDING) throw conflictExeption("The QR is issued after the booking is paid");
        throw NotfoundExeption("Journey pass not found");
    }
    await syncCancelled(pass);

    const details = await loadDetails(pass);
    // الـ QR = لينك لصفحة تفاصيل الرحلة، وجواه توكن البوابة متشفّر (شوف pass.crypto.js)
    const payload = buildPassPayload(pass.id, pass.nonce);
    if (format === "png") return { png: await QRCode.toBuffer(payload, { width: 360, margin: 2 }) };
    return { ...details, qr: { payload, viewUrl: payload, imageDataUrl: await QRCode.toDataURL(payload, { width: 360, margin: 2 }) } };
};

// ---------------------------------------------------------------- لما الحجز يتلغي: الـ QR يبطل في نفس اللحظة
export const cancelPassInTransaction = async ({ bookingId, transaction }) => {
    const [count] = await journeypassmodel.update(
        { status: "cancelled" },
        { where: { bookingId, status: "active" }, transaction }
    );
    return count;
};

// ---------------------------------------------------------------- صفحة الرحلة العامة (أي حد عمل اسكان للـ QR بالموبايل)
// بترجّع تفاصيل الرحلة + اسم الراكب بس: مفيش passId ولا nonce ولا bookingId ولا أي بيانات تانية للراكب (إيميل/موبايل/رقم قومي).
const PUBLIC_STATUS = {
    active: (d) => (d.inside ? "on_board" : d.validNow ? "valid_now" : new Date(d.validFrom) > new Date() ? "upcoming" : "expired"),
    completed: () => "completed",
    expired: () => "expired",
    cancelled: () => "cancelled"
};

export const viewPassPublic = async (token) => {
    const parsed = parsePassPayload(typeof token === "string" ? token : "");
    if (!parsed || parsed.version !== 3) throw NotfoundExeption("Ticket not found");
    const pass = await journeypassmodel.findByPk(parsed.passId);
    if (!pass || pass.nonce !== parsed.nonce) throw NotfoundExeption("Ticket not found");

    await expireStalePasses({ id: pass.id });
    await pass.reload();
    await syncCancelled(pass);
    const d = await loadDetails(pass);
    const rail = (await railInfoFor([pass.bookingId]).catch(() => new Map())).get(pass.bookingId);
    const booking = await bookingmodel.findByPk(pass.bookingId, {
        attributes: ["passengerId"],
        include: [{ model: passengermodel, as: "passenger", attributes: ["id"], include: [{ model: usermodel, as: "user", attributes: ["firstName", "lastName"] }] }]
    });
    const u = booking?.passenger?.user;
    return {
        ticket: "ARRIVE journey pass",
        passengerName: u ? `${u.firstName} ${u.lastName}`.trim() : null,
        state: (PUBLIC_STATUS[d.status] ?? PUBLIC_STATUS.expired)(d),
        status: d.status,
        validFrom: d.validFrom,
        validUntil: d.validUntil,
        plannedEnd: d.plannedEnd,
        completedAt: d.completedAt,
        legs: d.legs.map(({ tripId, ...l }) => l),
        ...(rail && { rail }),
        note: "Show this QR at the gate. Only ARRIVE gates can read the access code inside it."
    };
};

export const listMyPasses = async (user) => {
    const passenger = await passengermodel.findOne({ where: { userId: user.id } });
    if (!passenger) return { passes: [] };
    await expireStalePasses();
    const bookings = await bookingmodel.findAll({ where: { passengerId: passenger.id }, attributes: ["id"] });
    const passes = await journeypassmodel.findAll({
        where: { bookingId: bookings.map((b) => b.id) },
        order: [["createdAt", "DESC"]],
        limit: 50
    });
    const list = await Promise.all(passes.map(async (p) => loadDetails(await syncCancelled(p))));
    // ENR train tickets: train number, class, coach and seats for each direction
    const rail = await railInfoFor(passes.map((p) => p.bookingId)).catch(() => new Map());
    return { passes: list.map((p) => (rail.has(p.bookingId) ? { ...p, rail: rail.get(p.bookingId) } : p)) };
};

export const listPassScans = async (query = {}) => {
    const where = {};
    if (query.passId) {
        if (!isUuid(query.passId)) throw BadRequestExeption("passId must be a valid id");
        where.passId = query.passId;
    }
    const scans = await journeypassscanmodel.findAll({ where, order: [["createdAt", "DESC"]], limit: Math.min(parseInt(query.limit) || 50, 200) });
    return { scans };
};

class Reject extends Error {
    constructor(factory, reason, message, extra) {
        super(message);
        this.factory = factory;
        this.reason = reason;
        this.extra = extra;
    }
}
const reject = (factory, reason, message, extra = {}) => {
    throw new Reject(factory, reason, message, extra);
};

const stationMatches = (network, scannedId, expectedId) => {
    if (Number(scannedId) === Number(expectedId)) return true;
    const a = network.stations.get(Number(scannedId));
    const b = network.stations.get(Number(expectedId));
    if (!a || !b) return false;
    if (a.name.toLowerCase() === b.name.toLowerCase()) return true;
    return a.lat !== null && b.lat !== null && haversine(a, b) <= TRANSFER_WALK_METERS;
};

export const scanPass = async (admin, body = {}, { at } = {}) => {
    const { payload, gate, stationId } = body ?? {};
    if (!["entry", "exit"].includes(gate)) throw BadRequestExeption("gate must be entry or exit");
    if (stationId !== undefined && !Number.isInteger(Number(stationId))) throw BadRequestExeption("stationId must be a number");

    const log = (passId, result, reason) =>
        journeypassscanmodel.create({ passId, scannedBy: admin.id, gate, stationId: stationId ?? null, result, reason }).catch(() => {});

    const parsed = parsePassPayload(payload);
    if (!parsed) {
        await log(null, "rejected", "invalid_qr");
        throw BadRequestExeption("Invalid QR code");
    }

    const network = stationId !== undefined ? await loadNetwork() : null;

    try {
        const data = await sequelize.transaction(async (transaction) => {
            const pass = await journeypassmodel.findByPk(parsed.passId, { transaction, lock: transaction.LOCK.UPDATE });
            if (!pass || pass.nonce !== parsed.nonce) reject(BadRequestExeption, "invalid_qr", "Invalid QR code");

            const booking = await bookingmodel.findByPk(pass.bookingId, { transaction, lock: transaction.LOCK.UPDATE });
            if (booking.status === BookingStatusEnum.CANCELLED && pass.status === "active") {
                pass.status = "cancelled";
                await pass.save({ transaction });
            }
            if (pass.status === "cancelled") reject(conflictExeption, "not_valid", "The booking was cancelled");
            if (pass.status === "completed") {
                reject(conflictExeption, "already_completed", "The journey is already completed", { completedAt: pass.completedAt });
            }

            const now = at ?? new Date();
            const legs = await journeypasslegmodel.findAll({ where: { passId: pass.id }, order: [["position", "ASC"]], transaction });
            const stops = await bookingsegmentstopmodel.findAll({ where: { bookingSegmentId: legs.map((l) => l.bookingSegmentId) }, transaction });
            const stopBySeg = new Map(stops.map((s) => [s.bookingSegmentId, s]));
            const inside = legs.find((l) => l.enteredAt && !l.exitedAt);

            // التذكرة صالحة من محطة البداية لمحطة النهاية: سكان دخول مرة واحدة في الأول وسكان خروج مرة واحدة في الآخر.
            // التحويل من خط لخط (المحطات اللي في النص) مفيهوش سكان: الدخول بيفتح كل المواصلات والخروج بيقفلها كلها.
            const pending = legs.filter((l) => !l.exitedAt);
            let first, last;
            if (gate === "entry") {
                if (inside) reject(conflictExeption, "already_inside", "Already inside: scan the exit at the final station", { position: inside.position });

                if (!pass.enteredAt) {
                    if (pass.status === "expired" || now > pass.validUntil) {
                        if (pass.status === "active") {
                            pass.status = "expired";
                            await pass.save({ transaction });
                        }
                        reject(conflictExeption, "expired", "The pass expired (the extra time after the journey has passed)", { validUntil: pass.validUntil });
                    }
                    if (now < pass.validFrom) reject(conflictExeption, "too_early", "Too early for this journey", { validFrom: pass.validFrom });
                }
                if (!pending.length) reject(conflictExeption, "already_completed", "All legs were already used");
                [first, last] = [pending[0], pending[pending.length - 1]];

                const stop = stopBySeg.get(first.bookingSegmentId);
                if (network && !stationMatches(network, stationId, stop.boardStationId)) {
                    reject(conflictExeption, "wrong_station", `The journey starts at ${stop.boardName}`, { expected: stop.boardName });
                }
                for (const l of pending) {
                    l.enteredAt = now;
                    l.enteredBy = admin.id;
                    await l.save({ transaction });
                }
                if (!pass.enteredAt) pass.enteredAt = now;
                await ticketmodel.update(
                    { status: TicketStatusEnum.ENTERED },
                    { where: { bookingSegmentId: pending.map((l) => l.bookingSegmentId), status: TicketStatusEnum.ISSUED }, transaction }
                );
            } else {
                if (!inside) reject(conflictExeption, "not_inside", "No entry was scanned for this pass");
                [first, last] = [pending[0], pending[pending.length - 1]];

                const stop = stopBySeg.get(last.bookingSegmentId);
                if (network && !stationMatches(network, stationId, stop.alightStationId)) {
                    reject(conflictExeption, "wrong_station", `The journey ends at ${stop.alightName}`, { expected: stop.alightName });
                }
                // الخروج بيخلّص الرحلة كلها (حتى لو الراكب نزل قبل آخر محطة)
                for (const l of pending) {
                    if (!l.enteredAt) {
                        l.enteredAt = now;
                        l.enteredBy = admin.id;
                    }
                    l.exitedAt = now;
                    l.exitedBy = admin.id;
                    await l.save({ transaction });
                }
                await ticketmodel.update(
                    { status: TicketStatusEnum.USED },
                    { where: { bookingSegmentId: pending.map((l) => l.bookingSegmentId) }, transaction }
                );
                pass.status = "completed";
                pass.completedAt = now;
                if (booking.status === BookingStatusEnum.CONFIRMED) {
                    booking.status = BookingStatusEnum.COMPLETED;
                    await booking.save({ transaction });
                    // history row (also sends the "journey completed" notification)
                    await bookingstatushistorymodel.create({
                        bookingId: booking.id,
                        fromStatus: BookingStatusEnum.CONFIRMED,
                        toStatus: BookingStatusEnum.COMPLETED,
                        note: "Journey completed at the exit gate"
                    }, { transaction });
                }
            }

            pass.scanCount += 1;
            await pass.save({ transaction });

            const from = stopBySeg.get(first.bookingSegmentId);
            const to = stopBySeg.get(last.bookingSegmentId);
            return {
                result: "accepted",
                gate,
                passId: pass.id,
                bookingId: pass.bookingId,
                // الرحلة كلها: من محطة البداية لمحطة النهاية
                leg: { position: first.position, from: from.boardName, to: to.alightName },
                transfers: Math.max(0, pending.length - 1),
                journeyCompleted: pass.status === "completed",
                legsRemaining: legs.filter((l) => !l.exitedAt).length,
                at: now
            };
        });
        await log(data.passId, "accepted", gate === "entry" ? "entered" : "exited");
        return data;
    } catch (error) {
        if (error instanceof Reject) {
            await log(parsed.passId, "rejected", error.reason);
            throw error.factory(error.message, { reason: error.reason, ...error.extra });
        }
        throw error;
    }
};
