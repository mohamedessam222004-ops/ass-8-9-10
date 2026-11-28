import { Sequelize } from "sequelize";
import { db_uri } from "../modules/config.js"

export const sequelize = new Sequelize(db_uri, {
  dialect: "postgres",
  logging: false,
  pool: { max: 10, min: 0, idle: 10_000, acquire: 30_000 },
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
  await sequelize.query('CREATE INDEX IF NOT EXISTS bookings_proposal_jti_idx ON bookings ("proposalJti")')

  await ignoreCode('ALTER TABLE "wallets" ADD CONSTRAINT wallets_balance_non_negative CHECK ("balance" >= 0)', "42710")
  await sequelize.query("CREATE SEQUENCE IF NOT EXISTS invoice_number_seq")

  await sequelize.query('CREATE INDEX IF NOT EXISTS trips_route_start_idx ON trips (route_id, start_time)')

  console.log("DB connected succesful");
}
