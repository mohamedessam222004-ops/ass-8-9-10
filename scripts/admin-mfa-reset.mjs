// الأدمن ضيّع موبايله: بيمسح التحقق بخطوتين بتاعه ويقفل كل جلساته. أول دخول بعدها هيطلع QR جديد.
// بيتشغل على السيرفر بس (محتاج .env والداتابيز):  node scripts/admin-mfa-reset.mjs admin@example.com
import { sequelize } from "../src/db/connection.db.js";

const email = String(process.argv[2] ?? "").trim().toLowerCase();
if (!email.includes("@")) { console.error("usage: node scripts/admin-mfa-reset.mjs <admin email>"); process.exit(1); }

const [rows] = await sequelize.query(
    `UPDATE users SET "mfaSecret" = NULL, "mfaEnabledAt" = NULL, "mfaLastStep" = NULL, "failedLoginAttempts" = 0, "lockedUntil" = NULL
      WHERE email = :email AND role = 1 RETURNING id`, { replacements: { email } });
if (!rows.length) { console.error("No admin account with this email."); process.exitCode = 1; }
else {
    await sequelize.query(`UPDATE user_sessions SET "revokedAt" = now() WHERE "userId" = :id AND "revokedAt" IS NULL`, { replacements: { id: rows[0].id } });
    await sequelize.query(`INSERT INTO security_events (id, type, "userId", email, details, "createdAt") VALUES (gen_random_uuid(), 'mfa_reset', :id, :email, '{"via":"server script"}', now())`, { replacements: { id: rows[0].id, email } });
    console.log("MFA reset. The next admin sign-in shows a new QR code to scan.");
}
await sequelize.close();
