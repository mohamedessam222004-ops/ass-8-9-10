import crypto from "node:crypto";

// =====================================================================
// TOTP (RFC 6238): نفس الأكواد اللي بيطلعها Google Authenticator / Microsoft Authenticator / Authy.
// كود من 6 أرقام بيتغير كل 30 ثانية. بنقبل الخطوة الحالية ± خطوة (فرق ساعة الموبايل).
// =====================================================================

const STEP_SECONDS = 30;
const DIGITS = 6;
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export const base32Encode = (buffer) => {
    let bits = "", out = "";
    for (const byte of buffer) bits += byte.toString(2).padStart(8, "0");
    for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5).padEnd(5, "0"), 2)];
    return out;
};

export const base32Decode = (text) => {
    const clean = String(text).toUpperCase().replace(/=+$/, "").replace(/\s/g, "");
    let bits = "";
    for (const ch of clean) {
        const v = B32.indexOf(ch);
        if (v < 0) throw new Error("Invalid base32");
        bits += v.toString(2).padStart(5, "0");
    }
    const bytes = [];
    for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
    return Buffer.from(bytes);
};

export const newTotpSecret = () => base32Encode(crypto.randomBytes(20));

const hotp = (secret, counter) => {
    const msg = Buffer.alloc(8);
    msg.writeBigUInt64BE(BigInt(counter));
    const mac = crypto.createHmac("sha1", base32Decode(secret)).update(msg).digest();
    const offset = mac[mac.length - 1] & 0xf;
    const code = (mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** DIGITS;
    return String(code).padStart(DIGITS, "0");
};

export const currentStep = (now = Date.now()) => Math.floor(now / 1000 / STEP_SECONDS);

// بيرجّع رقم الخطوة اللي الكود بتاعها (عشان نمنع استخدام نفس الكود تاني)، أو null لو الكود غلط
export const verifyTotp = (secret, code, { window = 1, afterStep = null, now = Date.now() } = {}) => {
    const digits = String(code ?? "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/\s/g, "");
    if (!/^\d{6}$/.test(digits)) return null;
    const step = currentStep(now);
    for (let i = -window; i <= window; i++) {
        const candidate = step + i;
        if (afterStep !== null && candidate <= Number(afterStep)) continue;
        const expected = Buffer.from(hotp(secret, candidate));
        if (crypto.timingSafeEqual(expected, Buffer.from(digits))) return candidate;
    }
    return null;
};

export const totpCode = (secret, now = Date.now()) => hotp(secret, currentStep(now));

export const otpauthUrl = ({ secret, account, issuer }) =>
    `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;
