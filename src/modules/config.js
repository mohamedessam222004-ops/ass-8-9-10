import  { resolve } from "node:path";
import { config } from "dotenv";
export const NODE_ENV = process.env.NODE_ENV ?? 'development'
config ({ path:resolve(`.env.${NODE_ENV}`)})
export const ENC_KEY = process.env.ENC_KEY;

export const port = parseInt(process.env.port ?? "9000")
export const db_uri=process.env.db_uri
export const SALT =parseInt(process.env.SALT ?? "12")
export const IV_LENGTH =parseInt(process.env.IV_LENGTH ?? "12")
export const ACCESS_TOKEN_SIGNATURE = process.env.ACCESS_TOKEN_SIGNATURE;

export const ACCESS_ADMIN_TOKEN_SIGNATURE = process.env.ACCESS_ADMIN_TOKEN_SIGNATURE;
export const ACCESS_USER_TOKEN_SIGNATURE = process.env.ACCESS_USER_TOKEN_SIGNATURE;
export const REFRESH_ADMIN_TOKEN_SIGNATURE = process.env.REFRESH_ADMIN_TOKEN_SIGNATURE;
export const REFRESH_USER_TOKEN_SIGNATURE = process.env.REFRESH_USER_TOKEN_SIGNATURE;

export const ACCESS_TOKEN_EXPIRES_IN =parseInt(process.env.ACCESS_TOKEN_EXPIRES_IN ?? "18000")

export const REFRESH_TOKEN_SIGNATURE = process.env.REFRESH_TOKEN_SIGNATURE;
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
export const JOURNEY_PASS_EARLY_MINUTES = parseInt(process.env.JOURNEY_PASS_EARLY_MINUTES ?? "60")
export const JOURNEY_PASS_EXTRA_MINUTES = parseInt(process.env.JOURNEY_PASS_EXTRA_MINUTES ?? "120")
export const JOURNEY_WALK_SPEED_M_MIN = parseInt(process.env.JOURNEY_WALK_SPEED_M_MIN ?? "70")
export const JOURNEY_NEAR_STATION_METERS = parseInt(process.env.JOURNEY_NEAR_STATION_METERS ?? "2500")

export const PASSWORD_RESET_EXPIRES_IN_MINUTES =parseInt(process.env.PASSWORD_RESET_EXPIRES_IN_MINUTES ?? "15")
export const BOOKING_HOLD_MINUTES =parseInt(process.env.BOOKING_HOLD_MINUTES ?? "15")
export const BOOKING_CANCEL_CUTOFF_MINUTES =parseInt(process.env.BOOKING_CANCEL_CUTOFF_MINUTES ?? "60")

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

export const FRAUD_SCAN_INTERVAL_MINUTES = parseInt(process.env.FRAUD_SCAN_INTERVAL_MINUTES ?? "5")
export const FRAUD_MAX_FAILED_PAYMENTS_PER_HOUR = parseInt(process.env.FRAUD_MAX_FAILED_PAYMENTS_PER_HOUR ?? "3")
export const FRAUD_MAX_NEW_CARDS_PER_DAY = parseInt(process.env.FRAUD_MAX_NEW_CARDS_PER_DAY ?? "4")
export const FRAUD_MAX_TOPUPS_PER_HOUR = parseInt(process.env.FRAUD_MAX_TOPUPS_PER_HOUR ?? "5")
export const FRAUD_MAX_TOPUP_AMOUNT_PER_DAY = parseFloat(process.env.FRAUD_MAX_TOPUP_AMOUNT_PER_DAY ?? "10000")
export const FRAUD_MAX_CANCELLATIONS_PER_DAY = parseInt(process.env.FRAUD_MAX_CANCELLATIONS_PER_DAY ?? "5")
export const FRAUD_MAX_REUSED_QR_SCANS_PER_HOUR = parseInt(process.env.FRAUD_MAX_REUSED_QR_SCANS_PER_HOUR ?? "2")

export const OFFLINE_BUNDLE_HOURS = parseInt(process.env.OFFLINE_BUNDLE_HOURS ?? "24")
export const OFFLINE_MAX_SYNC_AGE_HOURS = parseInt(process.env.OFFLINE_MAX_SYNC_AGE_HOURS ?? "24")

export const AI_SERVICE_URL = (process.env.AI_SERVICE_URL ?? "http://localhost:8000").replace(/\/+$/, "")
export const AI_SERVICE_TIMEOUT_MS = parseInt(process.env.AI_SERVICE_TIMEOUT_MS ?? "8000")

export const JOURNEY_BOOKABLE_STATUSES = new Set((process.env.JOURNEY_BOOKABLE_STATUSES ?? "operating,under_construction,pending").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean))
