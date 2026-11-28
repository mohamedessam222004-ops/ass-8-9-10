
import crypto from "node:crypto";
import { IV_LENGTH, ENC_KEY } from "../../modules/config.js";

const KEY = Buffer.isBuffer(ENC_KEY)
    ? ENC_KEY
    : Buffer.from(ENC_KEY ?? "", "utf8");

if (KEY.length !== 32) {
    throw new Error("ENC_KEY must be exactly 32 bytes for aes-256-cbc");
}

if (IV_LENGTH !== 16) {
    throw new Error("IV_LENGTH must be 16 for aes-256-cbc");
}

export const encryption = async (plaintext) => {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv("aes-256-cbc", KEY, iv);

    let cipherText = cipher.update(plaintext, "utf8", "hex");
    cipherText += cipher.final("hex");

    return `${iv.toString("hex")}::${cipherText}`;
};

export const decryption = async (cipherText) => {
    const [hexIV, encryptedData, ...extra] = cipherText.split("::");

    if (!hexIV || !encryptedData || extra.length > 0) {
        throw new Error("Invalid encrypted data format");
    }

    const iv = Buffer.from(hexIV, "hex");

    if (iv.length !== 16 || !/^[0-9a-f]+$/i.test(hexIV)) {
        throw new Error("Invalid IV");
    }

    const decipher = crypto.createDecipheriv("aes-256-cbc", KEY, iv);

    let plaintext = decipher.update(encryptedData, "hex", "utf8");
    plaintext += decipher.final("utf8");

    return plaintext;
};
