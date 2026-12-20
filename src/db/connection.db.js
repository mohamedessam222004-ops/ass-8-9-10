import { Sequelize } from "sequelize";
import { db_uri, NODE_ENV } from "../modules/config.js"

// أمان الداتابيز: SSL لو الداتابيز على سيرفر تاني (DB_SSL=true)، ومهلة لأي query عشان محدش يعلّق الداتابيز.
// كل الـ queries بتستخدم replacements/bind (parameterized) ومفيش قيم من المستخدم بتتلزق في الـ SQL.
const DB_SSL = process.env.DB_SSL === "true"
const dbHost = (() => { try { return new URL(db_uri).hostname } catch { return "" } })()
if (NODE_ENV === "production" && !DB_SSL && !["localhost", "127.0.0.1", "::1", ""].includes(dbHost)) {
  console.warn("[security] WARNING: the database is on another machine but DB_SSL is not true (the connection is not encrypted)")
}

export const sequelize = new Sequelize(db_uri, {
  dialect: "postgres",
  logging: false,
  pool: { max: 10, min: 0, idle: 10_000, acquire: 30_000 },
  dialectOptions: {
    statement_timeout: parseInt(process.env.DB_STATEMENT_TIMEOUT_MS ?? "30000"),
    application_name: "arrive",
    ...(DB_SSL && { ssl: { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== "false" } })
  },
});

const ignoreCode = async (sql, code) => {
  try {
    await sequelize.query(sql)
  } catch (error) {
    if (error.original?.code !== code) throw error
  }
}

export const bootstrapdb = async () => {
  await sequelize.authenticate()
  await sequelize.sync()

  await sequelize.query('ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true')
  await sequelize.query('ALTER TABLE "user_sessions" ADD COLUMN IF NOT EXISTS "refreshJti" VARCHAR(64)')
  await sequelize.query('ALTER TABLE "user_sessions" ADD COLUMN IF NOT EXISTS "lastUsedAt" TIMESTAMP WITH TIME ZONE')
  await sequelize.query('ALTER TABLE "ticket_qr_codes" ADD COLUMN IF NOT EXISTS "enteredAt" TIMESTAMP WITH TIME ZONE')
  await sequelize.query('ALTER TABLE "ticket_qr_codes" ADD COLUMN IF NOT EXISTS "enteredBy" UUID')
  await sequelize.query('ALTER TABLE "bookings" ADD COLUMN IF NOT EXISTS "proposalJti" VARCHAR(64)')
  await sequelize.query('ALTER TABLE "password_resets" ADD COLUMN IF NOT EXISTS "attempts" INTEGER NOT NULL DEFAULT 0')
  await sequelize.query('ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "nationalId" TEXT')
  await sequelize.query('ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "nationalIdHash" VARCHAR(64)')
  await sequelize.query('ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "nationalIdLast4" VARCHAR(4)')
  await sequelize.query('CREATE UNIQUE INDEX IF NOT EXISTS users_national_id_hash_key ON users ("nationalIdHash")')
  await sequelize.query('CREATE INDEX IF NOT EXISTS bookings_proposal_jti_idx ON bookings ("proposalJti")')
  // الحماية: قفل الحساب + التحقق بخطوتين للأدمن
  await sequelize.query('ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "failedLoginAttempts" INTEGER NOT NULL DEFAULT 0')
  await sequelize.query('ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "lockedUntil" TIMESTAMP WITH TIME ZONE')
  await sequelize.query('ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "mfaSecret" TEXT')
  await sequelize.query('ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "mfaEnabledAt" TIMESTAMP WITH TIME ZONE')
  await sequelize.query('ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "mfaLastStep" BIGINT')
  await sequelize.query('ALTER TABLE "user_sessions" ADD COLUMN IF NOT EXISTS "mfa" BOOLEAN NOT NULL DEFAULT false')
  // أي جلسة أدمن مفتوحة من قبل التحقق بخطوتين بتتقفل (الأدمن يدخل تاني بالكود)
  await sequelize.query('UPDATE user_sessions s SET "revokedAt" = now() FROM users u WHERE u.id = s."userId" AND u.role = 1 AND s.mfa = false AND s."revokedAt" IS NULL')

  await ignoreCode('ALTER TABLE "wallets" ADD CONSTRAINT wallets_balance_non_negative CHECK ("balance" >= 0)', "42710")
  await sequelize.query("CREATE SEQUENCE IF NOT EXISTS invoice_number_seq")

  await sequelize.query('CREATE INDEX IF NOT EXISTS trips_route_start_idx ON trips (route_id, start_time)')

  console.log("DB connected succesful");
}
