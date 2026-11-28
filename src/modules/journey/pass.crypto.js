import crypto from "node:crypto";
import { ENC_KEY } from "../config.js";

const PREFIX = "ITS2";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const REGEX = new RegExp(`^${PREFIX}\\.(${UUID})\\.([0-9a-f]{16})\\.([A-Za-z0-9_-]{43})$`, "i");

const key = () => {
    if (!ENC_KEY) throw new Error("ENC_KEY is required to sign journey QR codes");
    return crypto.createHash("sha256").update(`${ENC_KEY}:journey-pass-qr`).digest();
};
const sign = (id, nonce) => crypto.createHmac("sha256", key()).update(`${id}.${nonce}`).digest("base64url");

export const newNonce = () => crypto.randomBytes(8).toString("hex");
export const buildPassPayload = (passId, nonce) => `${PREFIX}.${passId}.${nonce}.${sign(passId, nonce)}`;
export const isPassPayload = (payload) => typeof payload === "string" && payload.trim().startsWith(`${PREFIX}.`);

export const parsePassPayload = (payload) => {
    if (typeof payload !== "string" || payload.length > 200) return null;
    const m = REGEX.exec(payload.trim());
    if (!m) return null;
    const [, id, nonce, signature] = m;
    const expected = Buffer.from(sign(id.toLowerCase(), nonce.toLowerCase()));
    const received = Buffer.from(signature);
    if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) return null;
    return { passId: id.toLowerCase(), nonce: nonce.toLowerCase() };
};
