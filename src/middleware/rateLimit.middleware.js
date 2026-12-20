import { securityEvent } from "../common/security/audit.security.js";

// rate limit بالـ IP (ورا nginx لازم trust proxy يكون متظبط عشان req.ip يبقى IP الزائر الحقيقي)
export const rateLimit = ({ windowMs = 60_000, max = 20, name = "default", skip = null } = {}) => {
    const hits = new Map();

    const timer = setInterval(() => {
        const now = Date.now();
        for (const [key, entry] of hits) if (entry.resetAt <= now) hits.delete(key);
    }, windowMs);
    timer.unref();

    return (req, res, next) => {
        if (skip?.(req)) return next();
        const key = `${name}:${req.ip}`;
        const now = Date.now();
        let entry = hits.get(key);
        if (!entry || entry.resetAt <= now) {
            entry = { count: 0, resetAt: now + windowMs, reported: false };
            hits.set(key, entry);
        }
        entry.count += 1;

        res.set("RateLimit-Limit", String(max));
        res.set("RateLimit-Remaining", String(Math.max(max - entry.count, 0)));

        if (entry.count > max) {
            const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
            res.set("Retry-After", String(retryAfter));
            // حدث واحد في السجل الأمني لكل IP في كل فترة (مش مع كل طلب)
            if (!entry.reported) {
                entry.reported = true;
                securityEvent("rate_limited", { details: { limiter: name, path: req.path, max, windowSeconds: windowMs / 1000 } });
            }
            return next(new Error("Too many requests, please try again later", {
                cause: { status: 429, isses: { code: "rate_limited", retryAfter } }
            }));
        }
        return next();
    };
};
