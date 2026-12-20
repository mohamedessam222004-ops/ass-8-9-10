import { AsyncLocalStorage } from "node:async_hooks";

// =====================================================================
// سياق الطلب (IP + user agent) متاح لأي service من غير ما نمرّره في كل دالة،
// عشان السجل الأمني يعرف الطلب جه منين.
// =====================================================================
const requestContext = new AsyncLocalStorage();

export const requestContextMiddleware = (req, res, next) =>
    requestContext.run({ ip: req.ip ?? null, userAgent: String(req.headers["user-agent"] ?? "").slice(0, 300) || null }, next);

export const currentRequest = () => requestContext.getStore() ?? { ip: null, userAgent: null };

// بيتربط من connection-aware module (security.service) عشان الملف ده ميستوردش الداتابيز
let sink = null;
export const setSecurityEventSink = (fn) => { sink = fn; };

// بيكتب الحدث في السجل الأمني (security_events) + سطر في اللوج. عمره ما بيرمي error
export const securityEvent = (type, { userId = null, email = null, details = {} } = {}) => {
    const { ip, userAgent } = currentRequest();
    const event = { type, userId, email: email ? String(email).slice(0, 254) : null, ip, userAgent, details };
    console.warn(`[security] ${type}`, JSON.stringify({ userId, email: event.email, ip, ...details }));
    if (sink) Promise.resolve().then(() => sink(event)).catch((error) => console.error("security event failed:", error.message));
};
