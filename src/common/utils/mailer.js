import nodemailer from "nodemailer"
import { MAIL_FROM, NODE_ENV, SMTP_HOST, SMTP_PASS, SMTP_PORT, SMTP_SECURE, SMTP_USER } from "../../modules/config.js"

// إرسال الإيميلات عن طريق SMTP (Gmail / Outlook / أي مزود). الإعدادات في .env (SMTP_HOST ...).
// لو SMTP مش متظبط: وقت التطوير الكود بيتطبع في كونسول الباك اند عشان تقدر تجرب، وفي production بيتسجل تحذير.
let transport = null
const getTransport = () => {
    if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) return null
    transport ??= nodemailer.createTransport({
        host: SMTP_HOST,
        port: SMTP_PORT,
        secure: SMTP_SECURE,
        auth: { user: SMTP_USER, pass: SMTP_PASS }
    })
    return transport
}

export const mailConfigured = () => Boolean(getTransport())

const escapeHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c])

const otpTemplate = ({ name, code, minutes }) => {
    const digits = code.split("").map((d) => `<span style="display:inline-block;width:42px;height:52px;line-height:52px;margin:0 4px;border-radius:10px;background:#eef4ff;border:1px solid #c9dbfb;font-size:26px;font-weight:700;color:#0a1f3d;font-family:Arial,sans-serif">${d}</span>`).join("")
    return `<!DOCTYPE html><html><body style="margin:0;background:#f3f6fb;font-family:Arial,Helvetica,sans-serif;color:#0f1f38">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:28px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 8px 30px rgba(10,31,61,.08)">
<tr><td style="background:#061326;padding:22px 28px;color:#fff;font-size:22px;font-weight:700;letter-spacing:4px">ARRIVE</td></tr>
<tr><td style="padding:28px">
<p style="margin:0 0 6px;font-size:16px">Hi ${escapeHtml(name)},</p>
<p style="margin:0 0 20px;font-size:15px;color:#33475f">Use this code to reset your ARRIVE password:</p>
<div style="text-align:center;margin:0 0 20px;direction:ltr">${digits}</div>
<p style="margin:0 0 4px;font-size:13px;color:#5d6f88">The code expires in ${minutes} minutes and works once.</p>
<p style="margin:0 0 22px;font-size:13px;color:#5d6f88">If you did not ask for this, ignore this email. Your password stays the same.</p>
<hr style="border:0;border-top:1px solid #e3eaf5;margin:0 0 20px">
<div dir="rtl" style="text-align:right">
<p style="margin:0 0 6px;font-size:16px">أهلاً ${escapeHtml(name)}،</p>
<p style="margin:0 0 8px;font-size:15px;color:#33475f">ده كود إعادة تعيين كلمة المرور في ARRIVE: <b style="letter-spacing:3px;direction:ltr;unicode-bidi:embed">${code}</b></p>
<p style="margin:0;font-size:13px;color:#5d6f88">الكود صالح ${minutes} دقيقة ولمرة واحدة. لو مش انت اللي طلبته تجاهل الرسالة.</p>
</div>
</td></tr></table></td></tr></table></body></html>`
}

export const sendPasswordResetEmail = async ({ email, name, code, minutes }) => {
    const t = getTransport()
    if (!t) {
        if (NODE_ENV !== "production") console.log(`[mailer] SMTP is not configured. Password reset code for ${email}: ${code}`)
        else console.warn(`[mailer] SMTP is not configured: password reset email for ${email} was NOT sent`)
        return false
    }
    try {
        await t.sendMail({
            from: MAIL_FROM || SMTP_USER,
            to: email,
            subject: `${code} is your ARRIVE password reset code`,
            text: `Your ARRIVE password reset code is ${code}. It expires in ${minutes} minutes.\nكود إعادة تعيين كلمة المرور: ${code} (صالح ${minutes} دقيقة)`,
            html: otpTemplate({ name, code, minutes })
        })
        return true
    } catch (error) {
        // مانرجعش الخطأ للمستخدم (عشان مايعرفش الإيميلات المسجلة)، بس بنسجله للمطوّر
        console.error(`[mailer] failed to send to ${email}:`, error.message)
        return false
    }
}
