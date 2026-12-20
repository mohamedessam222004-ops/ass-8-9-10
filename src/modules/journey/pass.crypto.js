import crypto from "node:crypto";
import { ENC_KEY, GATE_QR_KEY, PUBLIC_WEB_URL } from "../config.js";

// =====================================================================
// QR الرحلة
//
// الجديد (ITS3): الـ QR = لينك  <PUBLIC_WEB_URL>/trip.html#ITS3.<token>
//   - أي موبايل يعمل اسكان بيفتح صفحة فيها تفاصيل الرحلة (من غير تسجيل دخول).
//   - <token> = AES-256-GCM(passId + nonce). محدش يقدر يقراه أو يعدّله أو يألّفه من غير المفتاح.
//     الموبايل بيشوف حروف ملخبطة بس؛ اللي بيفكه هو السيرفر لما البوابة (المايكروكنترولر) تبعته.
//   - صفحة التفاصيل بتبعت التوكن لـ /journey/pass/view والسيرفر بيرجّع تفاصيل الرحلة بس، عمره ما بيرجّع passId أو nonce.
//
// القديم (ITS2.<passId>.<nonce>.<hmac>): لسه مقبول على البوابات عشان أي QR اتحفظ قبل التحديث.
// =====================================================================

const LEGACY_PREFIX = "ITS2";
const PREFIX = "ITS3";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const LEGACY_REGEX = new RegExp(`^${LEGACY_PREFIX}\\.(${UUID})\\.([0-9a-f]{16})\\.([A-Za-z0-9_-]{43})$`, "i");
// 12 iv + 24 data + 16 tag = 52 bytes = 70 base64url chars. ممكن يكون جوه لينك (بعد # أو ?t=)
const TOKEN_REGEX = new RegExp(`(?:^|[#/?=&])(${PREFIX}\\.[A-Za-z0-9_-]{70})(?:$|[&#])`);

const derive = (label) => {
    const base = GATE_QR_KEY || ENC_KEY;
    if (!base) throw new Error("ENC_KEY is required to sign journey QR codes");
    return crypto.createHash("sha256").update(`${base}:${label}`).digest();
};
let cache = null;
const keys = () => (cache ??= { hmac: derive("journey-pass-qr"), enc: derive("journey-pass-gate-aes"), iv: derive("journey-pass-gate-iv") });

// ---------------------------------------------------------------- القديم
const sign = (id, nonce) => crypto.createHmac("sha256", keys().hmac).update(`${id}.${nonce}`).digest("base64url");
export const buildLegacyPassPayload = (passId, nonce) => `${LEGACY_PREFIX}.${passId}.${nonce}.${sign(passId, nonce)}`;

const parseLegacy = (text) => {
    const m = LEGACY_REGEX.exec(text);
    if (!m) return null;
    const [, id, nonce, signature] = m;
    const expected = Buffer.from(sign(id.toLowerCase(), nonce.toLowerCase()));
    const received = Buffer.from(signature);
    if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) return null;
    return { passId: id.toLowerCase(), nonce: nonce.toLowerCase(), version: 2 };
};

// ---------------------------------------------------------------- الجديد (متشفّر)
const AAD = Buffer.from(PREFIX);

// الـ iv ثابت لنفس الـ pass (مشتق بـ HMAC) عشان الـ QR يفضل هو هو كل مرة، والـ offline bundle يعرف الـ hash بتاعه.
// ده آمن هنا لأن كل pass ليه passId + nonce مختلفين (مفيش رسالتين بنفس الـ iv).
export const buildGateToken = (passId, nonce) => {
    const plain = Buffer.concat([Buffer.from(passId.replace(/-/g, ""), "hex"), Buffer.from(nonce, "hex")]);
    const iv = crypto.createHmac("sha256", keys().iv).update(plain).digest().subarray(0, 12);
    const cipher = crypto.createCipheriv("aes-256-gcm", keys().enc, iv);
    cipher.setAAD(AAD);
    const data = Buffer.concat([cipher.update(plain), cipher.final()]);
    return `${PREFIX}.${Buffer.concat([iv, data, cipher.getAuthTag()]).toString("base64url")}`;
};

const toUuid = (hex) => `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;

const openGateToken = (token) => {
    const raw = Buffer.from(token.slice(PREFIX.length + 1), "base64url");
    if (raw.length !== 52) return null;
    try {
        const decipher = crypto.createDecipheriv("aes-256-gcm", keys().enc, raw.subarray(0, 12));
        decipher.setAAD(AAD);
        decipher.setAuthTag(raw.subarray(36));
        const plain = Buffer.concat([decipher.update(raw.subarray(12, 36)), decipher.final()]);
        return { passId: toUuid(plain.subarray(0, 16).toString("hex")), nonce: plain.subarray(16).toString("hex"), version: 3 };
    } catch {
        return null;
    }
};

// ---------------------------------------------------------------- اللي بيستخدمه باقي الكود
export const buildPassUrl = (passId, nonce) => `${PUBLIC_WEB_URL}/trip.html#${buildGateToken(passId, nonce)}`;
// ده اللي بيتحط في الـ QR
export const buildPassPayload = buildPassUrl;

// التوكن لوحده من النص الممسوح (لينك كامل أو التوكن بس)
export const extractGateToken = (payload) => {
    if (typeof payload !== "string" || payload.length > 300) return null;
    const text = payload.trim();
    if (text.startsWith(`${PREFIX}.`)) return /^ITS3\.[A-Za-z0-9_-]{70}$/.test(text) ? text : null;
    return TOKEN_REGEX.exec(text)?.[1] ?? null;
};

export const isPassPayload = (payload) =>
    typeof payload === "string" && (payload.trim().startsWith(`${LEGACY_PREFIX}.`) || extractGateToken(payload) !== null);

export const parsePassPayload = (payload) => {
    if (typeof payload !== "string" || payload.length > 300) return null;
    const text = payload.trim();
    if (text.startsWith(`${LEGACY_PREFIX}.`)) return parseLegacy(text);
    const token = extractGateToken(text);
    return token ? openGateToken(token) : null;
};

// الـ offline bundle: sha256 لتوكن البوابة (الجزء من ITS3. لآخره)، مش اللينك كله،
// عشان لو عنوان الموقع اتغير الجهاز يفضل شغال. للـ QR القديم: sha256 للنص كله.
export const offlineHashKey = (payload) => extractGateToken(payload) ?? (typeof payload === "string" ? payload.trim() : "");

export const newNonce = () => crypto.randomBytes(8).toString("hex");
