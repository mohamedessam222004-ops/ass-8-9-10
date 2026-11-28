import crypto from "node:crypto";
import { ENC_KEY } from "../config.js";

const PREFIX = "ITS1";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PAYLOAD_REGEX = new RegExp(`^${PREFIX}\\.(${UUID})\\.([0-9a-f]{16})\\.([A-Za-z0-9_-]{43})$`, "i");

const key = () => {
    if (!ENC_KEY) throw new Error("ENC_KEY is required to sign ticket QR codes");
    return crypto.createHash("sha256").update(`${ENC_KEY}:ticket-qr`).digest();
};

const sign = (ticketId, nonce) =>
    crypto.createHmac("sha256", key()).update(`${ticketId}.${nonce}`).digest("base64url");

export const newNonce = () => crypto.randomBytes(8).toString("hex");

export const buildQrPayload = (ticketId, nonce) => `${PREFIX}.${ticketId}.${nonce}.${sign(ticketId, nonce)}`;

export const parseQrPayload = (payload) => {
    if (typeof payload !== "string" || payload.length > 200) return null;
    const match = PAYLOAD_REGEX.exec(payload.trim());
    if (!match) return null;

    const [, ticketId, nonce, signature] = match;
    const expected = Buffer.from(sign(ticketId.toLowerCase(), nonce.toLowerCase()));
    const received = Buffer.from(signature);
    if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) return null;

    return { ticketId: ticketId.toLowerCase(), nonce: nonce.toLowerCase() };
};
