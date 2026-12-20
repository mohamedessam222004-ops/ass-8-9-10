// =====================================================================
// تغيير مفتاح التشفير ENC_KEY (لو اتسرّب).
//   1) في .env: ENC_KEY_PREVIOUS = المفتاح القديم، ENC_KEY = مفتاح جديد (32 حرف بالظبط):
//        node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"
//   2) node scripts/rotate-enc-key.mjs            (تجربة: بيعدّ بس من غير ما يغيّر حاجة)
//      node scripts/rotate-enc-key.mjs --apply    (بيعيد التشفير فعلاً، كله في transaction واحدة)
//   3) بعد ما ينجح: امسح ENC_KEY_PREVIOUS من .env وأعد تشغيل السيرفر.
// بيعيد تشفير: رقم الموبايل، الرقم القومي (+ الـ hash بتاعه)، سر التحقق بخطوتين للأدمن.
// وبيلغي أكواد "نسيت كلمة المرور" اللي لسه مستخدمتش (اتعملت بالمفتاح القديم).
// ملحوظة: QR التذاكر وحزم أجهزة المسح أوفلاين متوقعة بمفتاح مشتق من ENC_KEY: بتتعمل من جديد لوحدها
// (التطبيق بيطلب QR جديد، وأجهزة المسح لازم تعمل sync عشان تاخد المفتاح العام الجديد).
// =====================================================================
import crypto from "node:crypto";
import { ENC_KEY, ENC_KEY_PREVIOUS } from "../src/modules/config.js";
import { sequelize } from "../src/db/connection.db.js";
import { decryptDetailed, encryption } from "../src/common/security/encryption.security.js";

const apply = process.argv.includes("--apply");
if (!ENC_KEY_PREVIOUS) {
    console.error("Set ENC_KEY_PREVIOUS (the old key) and ENC_KEY (the new key) in the .env file first.");
    process.exit(1);
}
if (ENC_KEY_PREVIOUS === ENC_KEY) {
    console.error("ENC_KEY and ENC_KEY_PREVIOUS are the same: generate a new ENC_KEY.");
    process.exit(1);
}

const nidHash = (nid) => crypto.createHmac("sha256", `${ENC_KEY}:national-id`).update(nid).digest("hex");
// مراجعة إن فك التشفير طلع قيمة منطقية (CBC بمفتاح غلط ممكن نادراً يطلع كلام فاضي)
const CHECKS = { phone: (v) => /^\+?\d{1,16}$/.test(v), nationalId: (v) => /^[23]\d{13}$/.test(v), mfaSecret: (v) => /^[A-Z2-7]{16,64}$/.test(v) };

const stats = { phone: 0, nationalId: 0, mfaSecret: 0, alreadyNew: 0, failed: [] };

await sequelize.authenticate();
await sequelize.transaction(async (transaction) => {
    const users = await sequelize.query(
        `SELECT id, phone, "nationalId", "mfaSecret" FROM users WHERE phone IS NOT NULL OR "nationalId" IS NOT NULL OR "mfaSecret" IS NOT NULL FOR UPDATE`,
        { type: sequelize.QueryTypes.SELECT, transaction }
    );
    for (const user of users) {
        const update = {};
        for (const field of ["phone", "nationalId", "mfaSecret"]) {
            const value = user[field];
            if (!value) continue;
            let result;
            try { result = decryptDetailed(value); } catch { stats.failed.push(`${user.id}.${field}`); continue; }
            if (!CHECKS[field](result.plaintext)) { stats.failed.push(`${user.id}.${field} (unexpected value)`); continue; }
            if (!result.legacy && !result.previousKey) { stats.alreadyNew++; continue; }
            update[field] = await encryption(result.plaintext);
            if (field === "nationalId") update.nationalIdHash = nidHash(result.plaintext);
            stats[field]++;
        }
        if (Object.keys(update).length && apply) {
            const sets = Object.keys(update).map((k) => `"${k}" = :${k}`).join(", ");
            await sequelize.query(`UPDATE users SET ${sets} WHERE id = :id`, { replacements: { ...update, id: user.id }, transaction });
        }
    }
    if (stats.failed.length) {
        throw new Error(`Could not decrypt ${stats.failed.length} value(s), nothing was changed:\n  ${stats.failed.slice(0, 20).join("\n  ")}`);
    }
    if (apply) {
        const [, reset] = await sequelize.query(`UPDATE password_resets SET "usedAt" = now() WHERE "usedAt" IS NULL`, { transaction });
        stats.resetCodesCancelled = reset?.rowCount ?? 0;
    }
}).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});

if (!process.exitCode) {
    console.log(`${apply ? "Re-encrypted" : "Would re-encrypt"}: phones ${stats.phone}, national IDs ${stats.nationalId}, admin MFA secrets ${stats.mfaSecret}; already on the new key: ${stats.alreadyNew}`);
    if (apply) console.log("Done. Remove ENC_KEY_PREVIOUS from the .env file and restart the servers.");
    else console.log("Dry run only. Run again with --apply to change the data.");
}
await sequelize.close();
