// اختبار إعدادات الإيميل (SMTP) من غير الموقع:  npm run mail:test   أو   npm run mail:test -- someone@example.com
// بيبعت رسالة تجربة فيها كود وهمي، ولو فيه مشكلة بيقولك السبب.
import nodemailer from "nodemailer";
import { MAIL_FROM, SMTP_HOST, SMTP_PASS, SMTP_PORT, SMTP_SECURE, SMTP_USER } from "../src/modules/config.js";
import { sendPasswordResetEmail } from "../src/common/utils/mailer.js";

const to = process.argv[2] || SMTP_USER;
if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
    console.log("❌ SMTP مش متظبط: املأ SMTP_USER و SMTP_PASS في .env.development");
    process.exit(1);
}
try {
    await nodemailer.createTransport({ host: SMTP_HOST, port: SMTP_PORT, secure: SMTP_SECURE, auth: { user: SMTP_USER, pass: SMTP_PASS } }).verify();
    console.log(`✅ الاتصال بـ ${SMTP_HOST} نجح بحساب ${SMTP_USER}`);
} catch (error) {
    console.log(`❌ الاتصال فشل: ${error.message}`);
    if (/535|Username and Password not accepted|BadCredentials/i.test(error.message)) {
        console.log("   الباسورد مرفوض: لازم تستخدم App Password (مش باسورد الجيميل العادي)، والتحقق بخطوتين لازم يكون مفعّل.");
    }
    process.exit(1);
}
const sent = await sendPasswordResetEmail({ email: to, name: "ARRIVE", code: "123456", minutes: 15 });
console.log(sent ? `✅ اتبعتت رسالة تجربة لـ ${to} (من ${MAIL_FROM || SMTP_USER}). بص في الـ Inbox أو الـ Spam.` : "❌ الإرسال فشل، بص على الرسالة اللي فوق.");
process.exit(sent ? 0 : 1);
