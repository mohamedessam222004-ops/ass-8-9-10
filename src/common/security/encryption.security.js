
import crypto from "node:crypto";
import { IV_LENGTH, ENC_KEY, ENC_KEY_PREVIOUS } from "../../modules/config.js";

// =====================================================================
// تشفير البيانات الحساسة في الداتابيز (رقم الموبايل، الرقم القومي، سر التحقق بخطوتين).
// الجديد: AES-256-GCM (بيكشف أي تلاعب أو مفتاح غلط)  ->  "g1::iv::tag::data"
// القديم: AES-256-CBC  ->  "iv::data"  (بيتقري بس، وscripts/rotate-enc-key.mjs بيحوّله للجديد)
// تغيير المفتاح: ENC_KEY = الجديد و ENC_KEY_PREVIOUS = القديم، وبعدين  node scripts/rotate-enc-key.mjs
// =====================================================================

const toKey = (value, name) => {
    const key = Buffer.isBuffer(value) ? value : Buffer.from(value ?? "", "utf8");
    if (key.length !== 32) throw new Error(`${name} must be exactly 32 bytes`);
    return key;
};

const KEY = toKey(ENC_KEY, "ENC_KEY");
const PREVIOUS_KEY = ENC_KEY_PREVIOUS ? toKey(ENC_KEY_PREVIOUS, "ENC_KEY_PREVIOUS") : null;

if (IV_LENGTH !== 16) {
    throw new Error("IV_LENGTH must be 16");
}

const GCM_PREFIX = "g1";

export const encryption = async (plaintext) => {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", KEY, iv);
    const data = Buffer.concat([cipher.update(String(plaintext), "utf8"), cipher.final()]);
    return `${GCM_PREFIX}::${iv.toString("hex")}::${cipher.getAuthTag().toString("hex")}::${data.toString("hex")}`;
};

const HEX = /^[0-9a-f]+$/i;

const decryptGcm = (key, iv, tag, data) => {
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
};

const decryptCbc = (key, iv, data) => {
    const decipher = crypto.createDecipheriv("aes-256-cbc", key, iv);
    return decipher.update(data, "hex", "utf8") + decipher.final("utf8");
};

// بيرجّع { plaintext, legacy, previousKey } عشان سكريبت تغيير المفتاح يعرف إيه اللي محتاج يتعاد تشفيره
export const decryptDetailed = (cipherText) => {
    const parts = String(cipherText ?? "").split("::");

    if (parts[0] === GCM_PREFIX) {
        const [, ivHex, tagHex, dataHex, ...extra] = parts;
        if (extra.length || ![ivHex, tagHex, dataHex].every((p) => p && HEX.test(p))) throw new Error("Invalid encrypted data format");
        const iv = Buffer.from(ivHex, "hex"), tag = Buffer.from(tagHex, "hex"), data = Buffer.from(dataHex, "hex");
        if (iv.length !== 12 || tag.length !== 16) throw new Error("Invalid encrypted data format");
        try {
            return { plaintext: decryptGcm(KEY, iv, tag, data), legacy: false, previousKey: false };
        } catch (error) {
            if (!PREVIOUS_KEY) throw error;
            return { plaintext: decryptGcm(PREVIOUS_KEY, iv, tag, data), legacy: false, previousKey: true };
        }
    }

    const [hexIV, encryptedData, ...extra] = parts;
    if (!hexIV || !encryptedData || extra.length > 0) throw new Error("Invalid encrypted data format");
    if (!HEX.test(hexIV) || !HEX.test(encryptedData)) throw new Error("Invalid encrypted data format");
    const iv = Buffer.from(hexIV, "hex");
    if (iv.length !== 16) throw new Error("Invalid IV");
    // البيانات القديمة (CBC) كلها اتشفرت بالمفتاح القديم: لو موجود نجربه الأول
    for (const [key, previousKey] of PREVIOUS_KEY ? [[PREVIOUS_KEY, true], [KEY, false]] : [[KEY, false]]) {
        try {
            return { plaintext: decryptCbc(key, iv, encryptedData), legacy: true, previousKey };
        } catch { /* try the next key */ }
    }
    throw new Error("Unable to decrypt data");
};

export const decryption = async (cipherText) => decryptDetailed(cipherText).plaintext;
