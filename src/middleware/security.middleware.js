import cors from "cors";
import { FORCE_HTTPS, HSTS_MAX_AGE, NODE_ENV } from "../modules/config.js";
import { securityEvent } from "../common/security/audit.security.js";

// =====================================================================
// حماية HTTP المشتركة بين الـ API الأساسي و admin-api:
// security headers، HTTPS إجباري، CORS مقفول على المواقع بتاعتنا، وحماية CSRF بفحص الـ Origin.
// =====================================================================

const isLoopback = (ip = "") => ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1";

// الـ API بيرجّع JSON بس: CSP قافلة كل حاجة، ومفيش iframes، ومفيش sniffing
export const securityHeaders = (req, res, next) => {
    res.set({
        "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "no-referrer",
        "Cross-Origin-Opener-Policy": "same-origin",
        "Cross-Origin-Resource-Policy": "cross-origin",
        "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
        "X-Permitted-Cross-Domain-Policies": "none",
        "Cache-Control": "no-store"
    });
    if (FORCE_HTTPS && req.secure) res.set("Strict-Transport-Security", `max-age=${HSTS_MAX_AGE}; includeSubDomains`);
    next();
};

// HTTPS إجباري (ورا nginx: app.set("trust proxy") لازم يكون متظبط عشان req.secure يقرا X-Forwarded-Proto).
// الطلبات المحلية من نفس السيرفر (فحص الصحة) مسموحة.
export const requireHttps = (req, res, next) => {
    if (!FORCE_HTTPS || req.secure) return next();
    if (isLoopback(req.socket?.remoteAddress) && !req.headers["x-forwarded-proto"]) return next();
    if (req.method === "GET" || req.method === "HEAD") {
        return res.redirect(308, `https://${req.hostname}${req.originalUrl}`);
    }
    return res.status(403).json({ error_message: "HTTPS is required", isses: { code: "https_required" } });
};

const ALLOWED_HEADERS = ["Authorization", "Content-Type", "Accept", "Accept-Language", "Idempotency-Key", "X-Scanner-Key"];
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];

// في الإنتاج: origins لازم تكون https، ولو القايمة فاضية مفيش أي موقع تاني يقدر يكلّم الـ API (تطبيق الموبايل مش بيبعت Origin)
// تطبيق الموبايل (Capacitor WebView) بيبعت Origin = http://localhost: مسموح دايماً (الـ origin ده موجود جوه الموبايل بس)
const MOBILE_APP_ORIGINS = (process.env.MOBILE_APP_ORIGINS ?? "http://localhost,https://localhost,capacitor://localhost")
    .split(",").map((o) => o.trim()).filter(Boolean);

const normalizeOrigins = (origins) => {
    const list = NODE_ENV === "production" ? origins.filter((o) => o.startsWith("https://")) : origins;
    if (NODE_ENV === "production" && !list.length) {
        console.warn("[security] WARNING: CORS_ORIGINS is empty: browsers on other websites cannot call this API");
    }
    return list;
};

export const corsPolicy = (origins, { allowMobileApp = true } = {}) => {
    const sites = normalizeOrigins(origins);
    // في التطوير: القايمة الفاضية = أي موقع
    const anyOrigin = NODE_ENV !== "production" && !sites.length;
    const list = [...sites, ...(allowMobileApp ? MOBILE_APP_ORIGINS : [])];
    return {
        allowed: (origin) => anyOrigin || list.includes(origin),
        middleware: cors({
            origin: anyOrigin ? true : list,
            methods: METHODS,
            allowedHeaders: ALLOWED_HEADERS,
            exposedHeaders: ["Retry-After", "RateLimit-Limit", "RateLimit-Remaining"],
            credentials: false,
            maxAge: 600
        })
    };
};

// CSRF: الـ API مش بيستخدم cookies (التوكن في Authorization header) فالمتصفح مش بيبعته لوحده.
// وكمان: أي طلب بيغيّر بيانات وجاي من موقع مش في القايمة بيترفض.
export const originGuard = (policy) => (req, res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    const origin = req.headers.origin;
    if (!origin || policy.allowed(origin)) return next();
    securityEvent("blocked_origin", { details: { origin: String(origin).slice(0, 200), path: req.path } });
    return res.status(403).json({ error_message: "Request origin is not allowed", isses: { code: "origin_not_allowed" } });
};
