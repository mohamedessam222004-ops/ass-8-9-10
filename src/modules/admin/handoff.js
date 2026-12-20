import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { ENC_KEY } from "../config.js";

// =====================================================================
// تحويل الأدمن من الموقع العادي للوحة الأدمن (موقع تاني = origin تاني، فمفيش localStorage مشترك):
// الباك اند الأساسي بيدّي كود لمرة واحدة صالح 60 ثانية، ولوحة الأدمن بتبدّله بتوكنز من admin-api.
// الكود مش هو التوكن نفسه، وبيتشال بعد أول استخدام (اللي بيستخدمه admin-api بس).
// =====================================================================

const TTL_SECONDS = 60;
const key = () => {
    if (!ENC_KEY) throw new Error("ENC_KEY is required");
    return crypto.createHash("sha256").update(`${ENC_KEY}:admin-handoff`).digest();
};

export const createHandoffCode = (user) =>
    jwt.sign({ sub: user.id, kind: "admin-handoff" }, key(), { algorithm: "HS256", expiresIn: TTL_SECONDS, jwtid: crypto.randomUUID() });

const used = new Map(); // jti -> وقت الانتهاء (في ذاكرة admin-api)
export const redeemHandoffCode = (code) => {
    let payload;
    try {
        payload = jwt.verify(String(code ?? ""), key(), { algorithms: ["HS256"] });
    } catch {
        return null;
    }
    if (payload.kind !== "admin-handoff" || !payload.jti) return null;
    const now = Date.now();
    for (const [jti, exp] of used) if (exp < now) used.delete(jti);
    if (used.has(payload.jti)) return null;
    used.set(payload.jti, payload.exp * 1000);
    return payload.sub;
};
