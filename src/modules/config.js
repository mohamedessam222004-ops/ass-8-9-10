import  { resolve } from "node:path";
import crypto from "node:crypto";
import { config } from "dotenv";
export const NODE_ENV = process.env.NODE_ENV ?? 'development'
config ({ path:resolve(`.env.${NODE_ENV}`), quiet: true })
export const ENC_KEY = process.env.ENC_KEY;

export const port = parseInt(process.env.port ?? "9000")
export const db_uri=process.env.db_uri
// bcrypt cost: أقل حاجة 12 (الملف القديم كان بيكتبها salt بحروف صغيرة)
export const SALT = Math.max(parseInt(process.env.SALT ?? process.env.salt ?? "12") || 12, 12)
export const IV_LENGTH =parseInt(process.env.IV_LENGTH ?? "12")

export const ACCESS_ADMIN_TOKEN_SIGNATURE = process.env.ACCESS_ADMIN_TOKEN_SIGNATURE;
export const ACCESS_USER_TOKEN_SIGNATURE = process.env.ACCESS_USER_TOKEN_SIGNATURE;
export const REFRESH_ADMIN_TOKEN_SIGNATURE = process.env.REFRESH_ADMIN_TOKEN_SIGNATURE;
export const REFRESH_USER_TOKEN_SIGNATURE = process.env.REFRESH_USER_TOKEN_SIGNATURE;

export const ACCESS_TOKEN_EXPIRES_IN =parseInt(process.env.ACCESS_TOKEN_EXPIRES_IN ?? "18000")

export const REFRESH_TOKEN_EXPIRES_IN =parseInt(process.env.REFRESH_TOKEN_EXPIRES_IN ?? "31536000")
export const WEB_CLIENT_ID=(process.env.WEB_CLIENT_ID ?? "").split(",").map((id) => id.trim()).filter(Boolean)
export const SESSION_MAX_AGE_DAYS = parseInt(process.env.SESSION_MAX_AGE_DAYS ?? "90")
export const CORS_ORIGINS = (process.env.CORS_ORIGINS ?? "").split(",").map((o) => o.trim()).filter(Boolean)
export const AUTH_RATE_LIMIT_PER_MINUTE = parseInt(process.env.AUTH_RATE_LIMIT_PER_MINUTE ?? (NODE_ENV === "production" ? "20" : "300"))

const REQUIRED_ENV = ["db_uri", "ENC_KEY", "ACCESS_USER_TOKEN_SIGNATURE", "ACCESS_ADMIN_TOKEN_SIGNATURE", "REFRESH_USER_TOKEN_SIGNATURE", "REFRESH_ADMIN_TOKEN_SIGNATURE"]
const missingEnv = REQUIRED_ENV.filter((name) => !process.env[name])
if (missingEnv.length) {
    throw new Error(`Missing required environment variables: ${missingEnv.join(", ")}`)
}
const signatures = [process.env.ACCESS_USER_TOKEN_SIGNATURE, process.env.ACCESS_ADMIN_TOKEN_SIGNATURE, process.env.REFRESH_USER_TOKEN_SIGNATURE, process.env.REFRESH_ADMIN_TOKEN_SIGNATURE]
if (new Set(signatures).size !== signatures.length) {
    throw new Error("Access/refresh and user/admin token signatures must all be different")
}

// ---- مراجعة المفاتيح: المفاتيح اللي اتسرّبت في تاريخ git (أو قيمة المثال) مرفوضة. في الإنتاج: التوقيعات لازم تكون طويلة وعشوائية
// (sha256 مختصر للقيم المسرّبة، مش القيم نفسها). اعمل مفاتيح جديدة بـ: node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
const LEAKED_SECRET_HASHES = new Set(["d7eb660506e4becf", "02e23175d6cf38f0", "e763a6dbdf7e5141", "cad4c70ec5d92393", "5397ac6d71d4ec1c", "d58c3345a651a269", "3f1f64314ae14eab", "9f2ca8a4a809f8c1"])
const shortHash = (v) => crypto.createHash("sha256").update(String(v)).digest("hex").slice(0, 16)
const leaked = ["ENC_KEY", "ACCESS_USER_TOKEN_SIGNATURE", "ACCESS_ADMIN_TOKEN_SIGNATURE", "REFRESH_USER_TOKEN_SIGNATURE", "REFRESH_ADMIN_TOKEN_SIGNATURE"]
    .filter((name) => LEAKED_SECRET_HASHES.has(shortHash(process.env[name])))
if (leaked.length) {
    const message = `These secrets were leaked (git history) and must be replaced: ${leaked.join(", ")}`
    // A leaked token signature lets anyone sign in as any user or admin: never start with one in production.
    // A leaked ENC_KEY only matters if someone also gets a copy of the database; the owner chose (2026-12-02) to
    // keep it for now, so it is a loud warning until it is rotated with scripts/rotate-enc-key.mjs.
    if (NODE_ENV === "production" && leaked.some((name) => name !== "ENC_KEY")) throw new Error(message)
    console.warn(`[security] WARNING: ${message}`)
}
if (NODE_ENV === "production") {
    const weak = signatures.filter((s) => s.length < 32)
    if (weak.length) throw new Error("Token signatures must be at least 32 random characters in production")
}
// المفتاح القديم (اختياري) بيتستخدم لفك التشفير بس، لحد ما scripts/rotate-enc-key.mjs يعيد تشفير البيانات بالمفتاح الجديد
export const ENC_KEY_PREVIOUS = process.env.ENC_KEY_PREVIOUS || null

// ---- الحماية العامة
export const FORCE_HTTPS = (process.env.FORCE_HTTPS ?? (NODE_ENV === "production" ? "true" : "false")) === "true"
export const HSTS_MAX_AGE = parseInt(process.env.HSTS_MAX_AGE ?? "31536000")
export const API_RATE_LIMIT_PER_MINUTE = parseInt(process.env.API_RATE_LIMIT_PER_MINUTE ?? (NODE_ENV === "production" ? "300" : "3000"))
// قفل الحساب: بعد LOGIN_MAX_ATTEMPTS محاولات غلط (باسورد أو كود الموبايل) الحساب بيتقفل LOGIN_LOCK_MINUTES دقيقة
export const LOGIN_MAX_ATTEMPTS = parseInt(process.env.LOGIN_MAX_ATTEMPTS ?? "5")
export const LOGIN_LOCK_MINUTES = parseInt(process.env.LOGIN_LOCK_MINUTES ?? "15")
// التحقق بخطوتين للأدمن (كود من تطبيق Google Authenticator / Microsoft Authenticator على الموبايل)
export const ADMIN_MFA_ISSUER = process.env.ADMIN_MFA_ISSUER ?? "ARRIVE Admin"
export const MFA_CHALLENGE_MINUTES = parseInt(process.env.MFA_CHALLENGE_MINUTES ?? "5")
// النشاط المشبوه: عدد محاولات الدخول الغلط من نفس الـ IP خلال 15 دقيقة اللي بعدها بيتسجل تنبيه
export const SUSPICIOUS_FAILED_LOGINS_PER_IP = parseInt(process.env.SUSPICIOUS_FAILED_LOGINS_PER_IP ?? "15")
export const JOURNEY_PASS_EARLY_MINUTES = parseInt(process.env.JOURNEY_PASS_EARLY_MINUTES ?? "60")
export const JOURNEY_PASS_EXTRA_MINUTES = parseInt(process.env.JOURNEY_PASS_EXTRA_MINUTES ?? "120")
export const JOURNEY_WALK_SPEED_M_MIN = parseInt(process.env.JOURNEY_WALK_SPEED_M_MIN ?? "70")
export const JOURNEY_NEAR_STATION_METERS = parseInt(process.env.JOURNEY_NEAR_STATION_METERS ?? "2500")

// ---- إرسال الإيميلات (كود إعادة تعيين كلمة المرور). Gmail: SMTP_HOST=smtp.gmail.com SMTP_PORT=465 SMTP_SECURE=true + App Password
export const SMTP_HOST = process.env.SMTP_HOST ?? ""
export const SMTP_PORT = parseInt(process.env.SMTP_PORT ?? "465")
export const SMTP_SECURE = (process.env.SMTP_SECURE ?? (String(process.env.SMTP_PORT ?? "465") === "465" ? "true" : "false")) === "true"
export const SMTP_USER = process.env.SMTP_USER ?? ""
export const SMTP_PASS = process.env.SMTP_PASS ?? ""
export const MAIL_FROM = process.env.MAIL_FROM ?? ""
export const PASSWORD_RESET_MAX_ATTEMPTS = parseInt(process.env.PASSWORD_RESET_MAX_ATTEMPTS ?? "5")
export const PASSWORD_RESET_RESEND_SECONDS = parseInt(process.env.PASSWORD_RESET_RESEND_SECONDS ?? "60")
export const PASSWORD_RESET_EXPIRES_IN_MINUTES =parseInt(process.env.PASSWORD_RESET_EXPIRES_IN_MINUTES ?? "15")
export const BOOKING_HOLD_MINUTES =parseInt(process.env.BOOKING_HOLD_MINUTES ?? "15")

export const JOURNEY_PROPOSAL_MINUTES = parseInt(process.env.JOURNEY_PROPOSAL_MINUTES ?? "10")
export const TRANSFER_BUFFER_MINUTES = parseInt(process.env.TRANSFER_BUFFER_MINUTES ?? "10")
export const TRANSFER_WALK_METERS = parseInt(process.env.TRANSFER_WALK_METERS ?? "300")
export const JOURNEY_MAX_TRANSFERS = parseInt(process.env.JOURNEY_MAX_TRANSFERS ?? "2")

export const CURRENCY = process.env.CURRENCY ?? "EGP"
export const PAYMENT_GATEWAY = (process.env.PAYMENT_GATEWAY ?? "mock").toLowerCase()
export const ALLOW_MOCK_GATEWAY_IN_PRODUCTION = process.env.ALLOW_MOCK_GATEWAY_IN_PRODUCTION === "true"
export const PAYMENT_MAX_ATTEMPTS =parseInt(process.env.PAYMENT_MAX_ATTEMPTS ?? "5")
export const TOPUP_MIN_AMOUNT =parseFloat(process.env.TOPUP_MIN_AMOUNT ?? "10")
export const TOPUP_MAX_AMOUNT =parseFloat(process.env.TOPUP_MAX_AMOUNT ?? "5000")
export const MAX_PAYMENT_METHODS =parseInt(process.env.MAX_PAYMENT_METHODS ?? "10")

export const TICKET_CHECKIN_EARLY_MINUTES = parseInt(process.env.TICKET_CHECKIN_EARLY_MINUTES ?? "60")
export const TICKET_CHECKIN_LATE_MINUTES = parseInt(process.env.TICKET_CHECKIN_LATE_MINUTES ?? "180")
export const TICKET_MAX_RIDE_MINUTES = parseInt(process.env.TICKET_MAX_RIDE_MINUTES ?? "240")

// ---- نقاط المكافأة: كل تذكرة (مقطع) = LOYALTY_POINTS_PER_TICKET نقطة، وكل LOYALTY_REDEEM_POINTS نقطة بتتحول أوتوماتيك LOYALTY_REDEEM_EGP جنيه في المحفظة
export const LOYALTY_POINTS_PER_TICKET = parseInt(process.env.LOYALTY_POINTS_PER_TICKET ?? "10")
export const LOYALTY_REDEEM_POINTS = parseInt(process.env.LOYALTY_REDEEM_POINTS ?? "100")
export const LOYALTY_REDEEM_EGP = parseFloat(process.env.LOYALTY_REDEEM_EGP ?? "10")

// ---- البروفايل الإجباري: الحجز والدفع مقفولين لحد ما الراكب يكمّل بياناته (الاسم والسن والرقم القومي ووسيلة دفع)
export const REQUIRE_COMPLETE_PROFILE = (process.env.REQUIRE_COMPLETE_PROFILE ?? "true") !== "false"
export const MIN_PASSENGER_AGE = parseInt(process.env.MIN_PASSENGER_AGE ?? "10")

// ---- لوحة الأدمن (باك اند منفصل admin-api + موقع منفصل)
export const ADMIN_PORT = parseInt(process.env.ADMIN_PORT ?? "4000")
export const ADMIN_WEB_URL = (process.env.ADMIN_WEB_URL ?? "http://localhost:5600").replace(/\/+$/, "")
export const ADMIN_CORS_ORIGINS = (process.env.ADMIN_CORS_ORIGINS ?? "").split(",").map((o) => o.trim()).filter(Boolean)

export const FRAUD_SCAN_INTERVAL_MINUTES = parseInt(process.env.FRAUD_SCAN_INTERVAL_MINUTES ?? "5")
export const FRAUD_MAX_FAILED_PAYMENTS_PER_HOUR = parseInt(process.env.FRAUD_MAX_FAILED_PAYMENTS_PER_HOUR ?? "3")
export const FRAUD_MAX_NEW_CARDS_PER_DAY = parseInt(process.env.FRAUD_MAX_NEW_CARDS_PER_DAY ?? "4")
export const FRAUD_MAX_TOPUPS_PER_HOUR = parseInt(process.env.FRAUD_MAX_TOPUPS_PER_HOUR ?? "5")
export const FRAUD_MAX_TOPUP_AMOUNT_PER_DAY = parseFloat(process.env.FRAUD_MAX_TOPUP_AMOUNT_PER_DAY ?? "10000")
export const FRAUD_MAX_CANCELLATIONS_PER_DAY = parseInt(process.env.FRAUD_MAX_CANCELLATIONS_PER_DAY ?? "5")
export const FRAUD_MAX_REUSED_QR_SCANS_PER_HOUR = parseInt(process.env.FRAUD_MAX_REUSED_QR_SCANS_PER_HOUR ?? "2")

export const OFFLINE_BUNDLE_HOURS = parseInt(process.env.OFFLINE_BUNDLE_HOURS ?? "24")
export const OFFLINE_MAX_SYNC_AGE_HOURS = parseInt(process.env.OFFLINE_MAX_SYNC_AGE_HOURS ?? "24")

// ---- المساعد الذكي (Claude): بيشتغل لو ANTHROPIC_API_KEY موجود (أو CHAT_AI_ENABLED=true)، وإلا المساعد العادي
export const CHAT_AI_ENABLED = (process.env.CHAT_AI_ENABLED ?? "auto") === "auto" ? Boolean(process.env.ANTHROPIC_API_KEY) : process.env.CHAT_AI_ENABLED === "true"
export const CHAT_AI_MODEL = process.env.CHAT_AI_MODEL ?? "claude-opus-5-5"
export const CHAT_AI_EFFORT = process.env.CHAT_AI_EFFORT ?? "low"
// web search for questions about things that change (news, opening hours, prices); billed per search by Anthropic
export const CHAT_AI_WEB_SEARCH = (process.env.CHAT_AI_WEB_SEARCH ?? "true") === "true"
// البحث عن أي مكان في مصر (أحياء، مولات، جامعات...) على OpenStreetMap
export const GEOCODER_URL = (process.env.GEOCODER_URL ?? "https://nominatim.openstreetmap.org").replace(/\/+$/, "")

export const AI_SERVICE_URL = (process.env.AI_SERVICE_URL ?? "http://localhost:8000").replace(/\/+$/, "")
export const AI_SERVICE_TIMEOUT_MS = parseInt(process.env.AI_SERVICE_TIMEOUT_MS ?? "8000")

export const JOURNEY_BOOKABLE_STATUSES = new Set((process.env.JOURNEY_BOOKABLE_STATUSES ?? "operating,under_construction,pending").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean))

// ---- QR الرحلة: لينك بيفتح صفحة تفاصيل الرحلة على أي موبايل، وجواه توكن بوابة متشفّر (AES-256-GCM)
// الصفحة: <PUBLIC_WEB_URL>/trip.html#ITS3.<token>  (الجزء بعد # مبيوصلش لأي سيرفر ويب)
export const PUBLIC_WEB_URL = (process.env.PUBLIC_WEB_URL ?? "http://localhost:5500").replace(/\/+$/, "")
// مفتاح تشفير توكن البوابة (اختياري). لو فاضي بيتشتق من ENC_KEY. لو اتغيّر كل الـ QR القديمة (ITS3) بتبطل.
export const GATE_QR_KEY = process.env.GATE_QR_KEY || null

// كل البوابات تشتغل في أي محطة وتحدد دخول/خروج لوحدها (السيرفر بيتأكد بس إن التذكرة موجودة ومدفوعة وصالحة ومش مستخدمة)
// عشان ترجع لنظام "كل بوابة في محطتها": SCANNER_ANY_STATION=false في الـ .env
export const SCANNER_ANY_STATION = (process.env.SCANNER_ANY_STATION ?? "true").toLowerCase() !== "false"
