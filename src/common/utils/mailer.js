import { NODE_ENV } from "../../modules/config.js"

export const sendPasswordResetEmail = async ({ email, token }) => {
    if (NODE_ENV !== "production") {
        console.log(`[mailer] password reset token for ${email}: ${token}`)
        return
    }
    console.warn(`[mailer] no mail provider configured: password reset email for ${email} was NOT sent`)
}
