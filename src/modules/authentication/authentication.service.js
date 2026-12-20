import crypto from "node:crypto";
import { notifyLogin } from "../notification/notification.service.js";
import { profileStatus } from "../user/profile.service.js";
import { Op } from "sequelize";
import { OAuth2Client } from "google-auth-library";
import {
    BadRequestExeption,
    conflictExeption,
    forbiddenExeption,
    NotfoundExeption,
    unauthorizedExeption
} from "../../common/exceptions/error.exceptions.js";
import jwt from "jsonwebtoken";
import QRCode from "qrcode";
import {
    hash, compare, encryption, decryption, createLoginCredentials, newTokenId,
    newTotpSecret, verifyTotp, otpauthUrl, securityEvent
} from "../../common/security/index.js";
import { usermodel, usersessionmodel, userdevicemodel, passwordresetmodel, sequelize } from "../../db/model/index.js";
import {
    WEB_CLIENT_ID,
    REFRESH_TOKEN_EXPIRES_IN,
    PASSWORD_RESET_EXPIRES_IN_MINUTES,
    PASSWORD_RESET_MAX_ATTEMPTS,
    PASSWORD_RESET_RESEND_SECONDS,
    ENC_KEY,
    SESSION_MAX_AGE_DAYS,
    ACCESS_ADMIN_TOKEN_SIGNATURE,
    ADMIN_MFA_ISSUER,
    ADMIN_WEB_URL,
    MFA_CHALLENGE_MINUTES
} from "../config.js";
import { providerEnum, RoleEnum } from "../../common/enum/user.gender.js";
import { assertNotLocked, clearFailedAttempts, registerFailedAttempt } from "../security/security.service.js";
import { DevicePlatformEnum } from "../../common/enum/index.js";
import {
    isEmail,
    isPhone,
    isStrongPassword,
    isUuid,
    normalizePhone,
    splitFullName
} from "../../common/utils/index.js";
import { sendPasswordResetEmail } from "../../common/utils/mailer.js";
import { ensurePassenger } from "../user/passenger.service.js";

const PASSWORD_RULE = "password must be 8-128 characters and contain at least one letter and one number";

const DUMMY_HASH = await hash(crypto.randomBytes(16).toString("hex"));

const googleClient = new OAuth2Client();

const verifyGoogleAccount = async (idToken) => {
    if (typeof idToken !== "string" || !idToken) throw BadRequestExeption("idToken is required");
    if (!WEB_CLIENT_ID.length) throw new Error("WEB_CLIENT_ID is not configured");

    let ticket;
    try {
        ticket = await googleClient.verifyIdToken({ idToken, audience: WEB_CLIENT_ID });
    } catch {
        throw unauthorizedExeption("Invalid Google token");
    }

    const payload = ticket.getPayload();
    if (!payload?.email || !payload.email_verified) throw BadRequestExeption("Email Not Verified");
    return payload;
};

const sha256 = (value) => crypto.createHash("sha256").update(value).digest("hex");

const sessionExpiry = (createdAt = new Date()) =>
    new Date(Math.min(
        Date.now() + REFRESH_TOKEN_EXPIRES_IN * 1000,
        new Date(createdAt).getTime() + SESSION_MAX_AGE_DAYS * 24 * 3600 * 1000
    ));

const cleanDeviceInfo = (deviceInfo) => (typeof deviceInfo === "string" ? deviceInfo.slice(0, 500) : null);

export const loginUser = async ({ user, issuer, deviceInfo, isNew = false, mfa = false }) => {
    // الأدمن مينفعش ياخد جلسة من غير التحقق بخطوتين
    if (user.role === RoleEnum.ADMIN && !mfa) throw adminPanelRequired();
    const jti = newTokenId();
    const now = new Date();
    const session = await usersessionmodel.create({
        userId: user.id,
        deviceInfo: cleanDeviceInfo(deviceInfo),
        refreshJti: jti,
        lastUsedAt: now,
        expiresAt: sessionExpiry(now),
        mfa
    });

    const tokens = await createLoginCredentials({
        user,
        issuer,
        sessionId: session.id,
        jti,
        sessionExpiresAt: session.expiresAt
    });
    // the bell: "new sign-in" (or "welcome" for a new Google account)
    notifyLogin({ user, deviceInfo, isNew });
    // الواجهة بتعرف منها لو لازم تودّي الراكب لصفحة البيانات الإجبارية
    return { ...tokens, user, profile: await profileStatus(user) };
};

export const signup = async (body = {}) => {
    const { email, password, username, phone } = body ?? {};

    if (!isEmail(email)) throw BadRequestExeption("a valid email is required");
    if (!isStrongPassword(password)) throw BadRequestExeption(PASSWORD_RULE);
    const name = splitFullName(username);
    if (!name || name.firstName.length < 2) throw BadRequestExeption("username is required (at least 2 characters)");
    if (phone !== undefined && phone !== null && phone !== "" && !isPhone(phone)) {
        throw BadRequestExeption("phone must be 8-15 digits");
    }

    const duplicatedAccount = await usermodel.findOne({ where: { email }, attributes: ["id"] });
    if (duplicatedAccount) throw conflictExeption("Email Exisist");

    const created = await sequelize.transaction(async (transaction) => {
        const account = await usermodel.create(
            {
                email,
                password: await hash(password),
                firstName: name.firstName,
                lastName: name.lastName,
                phone: phone ? await encryption(normalizePhone(phone)) : null
            },
            { transaction }
        );
        await ensurePassenger(account.id, { transaction });
        return account;
    });
    notifyLogin({ user: created, isNew: true });
    return created;
};

// زرار الموقع المخصّص (من غير اسم وصورة الحساب) بيرجّع access token بدل الـ ID token.
// بنتأكد منه عند جوجل: لازم يكون طالع للـ client id بتاعنا (aud/azp) وفيه صلاحية الإيميل، وبعدها بناخد بيانات الحساب.
const verifyGoogleAccessToken = async (accessToken) => {
    if (typeof accessToken !== "string" || !accessToken || accessToken.length > 4096) throw BadRequestExeption("accessToken is required");
    if (!WEB_CLIENT_ID.length) throw new Error("WEB_CLIENT_ID is not configured");
    const google = async (url) => {
        const res = await fetch(url, { headers: { authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(8000) }).catch(() => null);
        if (!res?.ok) unauthorizedExeption("Invalid Google token");
        return res.json();
    };
    const info = await google(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`);
    if (!WEB_CLIENT_ID.includes(info.aud) && !WEB_CLIENT_ID.includes(info.azp)) unauthorizedExeption("Invalid Google token");
    if (Number(info.expires_in) <= 0) unauthorizedExeption("Invalid Google token");
    const profile = await google("https://openidconnect.googleapis.com/v1/userinfo");
    if (!profile?.email || !profile.email_verified || (info.email && info.email !== profile.email)) throw BadRequestExeption("Email Not Verified");
    return { name: profile.name, email: profile.email, picture: profile.picture };
};

export const signupWithGmail = async ({ idToken, accessToken, deviceInfo } = {}, issuer, userAgent) => {
    const { name, email, picture } = accessToken ? await verifyGoogleAccessToken(accessToken) : await verifyGoogleAccount(idToken);

    const existAccount = await usermodel.findOne({ where: { email } });
    if (existAccount) {
        if (existAccount.provider !== providerEnum.GOOGLE) {
            throw conflictExeption("Email exists with another provider");
        }
        if (existAccount.isActive === false) throw forbiddenExeption("Account is deactivated");
        assertNotLocked(existAccount);
        if (existAccount.role === RoleEnum.ADMIN) throw adminPanelRequired();

        return { status: 200, data: await loginUser({ user: existAccount, issuer, deviceInfo: deviceInfo ?? userAgent }) };
    }

    const fullName = splitFullName(name) ?? splitFullName(email.split("@")[0]);
    const user = await sequelize.transaction(async (transaction) => {
        const created = await usermodel.create(
            {
                email,
                firstName: fullName.firstName.padEnd(2, "_"),
                lastName: fullName.lastName.padEnd(2, "_"),
                confirmEmail: new Date(),
                provider: providerEnum.GOOGLE,
                image: picture ?? null
            },
            { transaction }
        );
        await ensurePassenger(created.id, { transaction });
        return created;
    });

    return { status: 201, data: await loginUser({ user, issuer, deviceInfo: deviceInfo ?? userAgent, isNew: true }) };
};

// الأدمن بيدخل من لوحة الأدمن بس (باسورد + كود من الموبايل)
const adminPanelRequired = () => forbiddenExeption("Admin accounts sign in from the admin panel with a verification code", {
    isses: { code: "admin_panel_required", adminUrl: ADMIN_WEB_URL }
});

// الإيميل والباسورد + قفل الحساب بعد LOGIN_MAX_ATTEMPTS محاولات غلط لمدة LOGIN_LOCK_MINUTES دقيقة
export const verifyCredentials = async (body = {}) => {
    const { email, password } = body ?? {};
    if (typeof email !== "string" || !email.trim() || email.length > 254) throw BadRequestExeption("email is required");
    if (typeof password !== "string" || !password || password.length > 128) throw BadRequestExeption("password is required");

    // حساب جوجل اللي عمل باسورد عن طريق "نسيت كلمة السر" يقدر يدخل بالباسورد كمان
    const account = await usermodel.findOne({ where: { email } });
    assertNotLocked(account);

    const match = await compare(password, account?.password ?? DUMMY_HASH).catch(() => false);
    if (!account) {
        securityEvent("login_failed", { email, details: { reason: "unknown_email" } });
        throw unauthorizedExeption("Invalid email or password");
    }
    if (!match) {
        const { attemptsLeft } = await registerFailedAttempt(account, "password");
        throw unauthorizedExeption("Invalid email or password", { isses: { code: "invalid_credentials", attemptsLeft } });
    }
    if (account.isActive === false) throw forbiddenExeption("Account is deactivated");
    return account;
};

export const login = async (body = {}, issuer, userAgent) => {
    const account = await verifyCredentials(body);
    if (account.role === RoleEnum.ADMIN) throw adminPanelRequired();
    await clearFailedAttempts(account);
    return await loginUser({ user: account, issuer, deviceInfo: body?.deviceInfo ?? userAgent });
};

// ---------------------------------------------------------------- دخول الأدمن: الإيميل والباسورد بس
// صاحب المشروع قرر (2026-12-03) إن الأدمن يدخل من غير كود تحقق (لا SMS ولا تطبيق مصادقة).
// اللي لسه موجود: الأدمن بيدخل من لوحة الأدمن بس (الموقع العادي بيرفضه)، و5 باسوردات غلط = الحساب يتقفل 15 دقيقة.
// الجلسة بتتعلّم mfa=true لأن ده بقى الطريق الوحيد المسموح لدخول الأدمن (decodeToken بيرفض أي جلسة أدمن من غيره).
export const adminLogin = async (body = {}, issuer, userAgent) => {
    const account = await verifyCredentials(body);
    if (account.role !== RoleEnum.ADMIN) {
        securityEvent("admin_login_denied", { userId: account.id, email: account.email });
        throw forbiddenExeption("This account does not have admin access");
    }
    await clearFailedAttempts(account);
    securityEvent("admin_login", { userId: account.id, email: account.email, details: { method: "password" } });
    const deviceInfo = `admin-panel ${body?.deviceInfo ?? userAgent ?? ""}`.slice(0, 500);
    return await loginUser({ user: account, issuer, deviceInfo, mfa: true });
};

export const refreshTokens = async (user, payload, session, issuer) => {
    const newJti = newTokenId();
    const now = new Date();
    const expiresAt = sessionExpiry(session.createdAt);

    const [rotated] = await usersessionmodel.update(
        { refreshJti: newJti, lastUsedAt: now, expiresAt },
        {
            where: {
                id: session.id,
                userId: user.id,
                refreshJti: payload.jti,
                revokedAt: null,
                expiresAt: { [Op.gt]: now }
            }
        }
    );

    if (!rotated) {
        await usersessionmodel.update({ revokedAt: now }, { where: { id: session.id, revokedAt: null } });
        securityEvent("refresh_token_reused", { userId: user.id, email: user.email, details: { sessionId: session.id } });
        throw unauthorizedExeption("Refresh token was already used, please log in again", {
            isses: { code: "refresh_token_reused" }
        });
    }

    return await createLoginCredentials({ user, issuer, sessionId: session.id, jti: newJti, sessionExpiresAt: expiresAt });
};

export const logout = async (payload) => {
    await usersessionmodel.update(
        { revokedAt: new Date() },
        { where: { id: payload.sid, revokedAt: null } }
    );
    return { loggedOut: true };
};

export const logoutAll = async (user) => {
    const [revoked] = await usersessionmodel.update(
        { revokedAt: new Date() },
        { where: { userId: user.id, revokedAt: null } }
    );
    return { revokedSessions: revoked };
};

export const listSessions = async (user, currentSessionId) => {
    const sessions = await usersessionmodel.findAll({
        where: { userId: user.id, revokedAt: null, expiresAt: { [Op.gt]: new Date() } },
        order: [["createdAt", "DESC"]]
    });

    return sessions.map((session) => ({
        id: session.id,
        deviceInfo: session.deviceInfo,
        createdAt: session.createdAt,
        lastUsedAt: session.lastUsedAt,
        expiresAt: session.expiresAt,
        current: session.id === currentSessionId
    }));
};

export const revokeSession = async (user, sessionId) => {
    if (!isUuid(sessionId)) throw BadRequestExeption("invalid session id");

    const [revoked] = await usersessionmodel.update(
        { revokedAt: new Date() },
        { where: { id: sessionId, userId: user.id, revokedAt: null } }
    );
    if (!revoked) throw NotfoundExeption("Session not found");
    return { revoked: true };
};

export const changePassword = async (user, currentSessionId, body = {}) => {
    const { oldPassword, newPassword } = body ?? {};
    if (user.provider !== providerEnum.SYSTEM) throw BadRequestExeption("This account signs in with Google");
    if (typeof oldPassword !== "string" || !oldPassword) throw BadRequestExeption("oldPassword is required");
    if (!isStrongPassword(newPassword)) throw BadRequestExeption(PASSWORD_RULE.replace("password", "newPassword"));

    const account = await usermodel.findByPk(user.id);
    assertNotLocked(account);
    if (!(await compare(oldPassword, account.password).catch(() => false))) {
        const { attemptsLeft } = await registerFailedAttempt(account, "password");
        throw BadRequestExeption("Old password is incorrect", { isses: { attemptsLeft } });
    }
    securityEvent("password_changed", { userId: account.id, email: account.email });

    await sequelize.transaction(async (transaction) => {
        account.password = await hash(newPassword);
        await account.save({ transaction });
        await usersessionmodel.update(
            { revokedAt: new Date() },
            { where: { userId: user.id, revokedAt: null, id: { [Op.ne]: currentSessionId } }, transaction }
        );
    });
    return { message: "Password changed, other devices were logged out" };
};

// ---------------------------------------------------------------- نسيت كلمة المرور (OTP على الإيميل)
// كود من 6 أرقام بيتبعت على الإيميل: صالح PASSWORD_RESET_EXPIRES_IN_MINUTES دقيقة، لمرة واحدة،
// وبعد PASSWORD_RESET_MAX_ATTEMPTS محاولات غلط بيتلغي. مفيش إعادة إرسال قبل PASSWORD_RESET_RESEND_SECONDS ثانية.
// الرد دايماً واحد سواء الإيميل متسجل أو لأ (عشان محدش يعرف مين عنده حساب).
const otpHash = (userId, code) => crypto.createHmac("sha256", `${ENC_KEY}:password-reset`).update(`${userId}:${code}`).digest("hex");
const RESET_CODE_RE = /^\d{6}$/;
const latinDigits = (v) => String(v ?? "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/\s/g, "");

export const forgotPassword = async ({ email } = {}) => {
    if (!isEmail(email)) throw BadRequestExeption("a valid email is required");
    const response = {
        message: "If an account exists for this email, a 6-digit code has been sent to it",
        expiresInMinutes: PASSWORD_RESET_EXPIRES_IN_MINUTES,
        resendAfterSeconds: PASSWORD_RESET_RESEND_SECONDS
    };

    // أي حساب (حتى اللي اتعمل بجوجل) يقدر ياخد كود ويعمل باسورد
    const account = await usermodel.findOne({ where: { email } });
    if (!account || account.isActive === false) return response;

    // إعادة الإرسال: كود واحد كل دقيقة
    const last = await passwordresetmodel.findOne({ where: { userId: account.id, usedAt: null }, order: [["createdAt", "DESC"]] });
    if (last && Date.now() - new Date(last.createdAt).getTime() < PASSWORD_RESET_RESEND_SECONDS * 1000) return response;

    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
    await sequelize.transaction(async (transaction) => {
        await passwordresetmodel.update({ usedAt: new Date() }, { where: { userId: account.id, usedAt: null }, transaction });
        await passwordresetmodel.create(
            { userId: account.id, tokenHash: otpHash(account.id, code), expiresAt: new Date(Date.now() + PASSWORD_RESET_EXPIRES_IN_MINUTES * 60000) },
            { transaction }
        );
    });

    await sendPasswordResetEmail({ email: account.email, name: account.firstName, code, minutes: PASSWORD_RESET_EXPIRES_IN_MINUTES });
    return response;
};

// بيتأكد من الكود (ومن غير ما يستهلكه لو consume = false). الغلط بيزوّد عدد المحاولات
const checkResetCode = async ({ email, code }, { consume = false, transaction } = {}) => {
    const digits = latinDigits(code);
    if (!isEmail(email) || !RESET_CODE_RE.test(digits)) throw BadRequestExeption("Enter the 6-digit code from the email", { code: "invalid_code" });
    const account = await usermodel.findOne({ where: { email }, transaction });
    const reset = account && await passwordresetmodel.findOne({
        where: { userId: account.id, usedAt: null, expiresAt: { [Op.gt]: new Date() } },
        order: [["createdAt", "DESC"]],
        transaction,
        ...(transaction && { lock: transaction.LOCK.UPDATE })
    });
    if (!reset) throw BadRequestExeption("This code has expired. Request a new code", { code: "code_expired" });

    const expected = Buffer.from(reset.tokenHash);
    const got = Buffer.from(otpHash(account.id, digits));
    if (expected.length !== got.length || !crypto.timingSafeEqual(expected, got)) {
        securityEvent("reset_code_failed", { userId: account.id, email: account.email, details: { attempts: reset.attempts + 1 } });
        reset.attempts += 1;
        if (reset.attempts >= PASSWORD_RESET_MAX_ATTEMPTS) reset.usedAt = new Date();
        await reset.save({ transaction });
        const left = PASSWORD_RESET_MAX_ATTEMPTS - reset.attempts;
        if (left <= 0) throw BadRequestExeption("Too many wrong codes. Request a new code", { code: "too_many_attempts" });
        throw BadRequestExeption("Wrong code", { code: "wrong_code", attemptsLeft: left });
    }
    if (consume) {
        reset.usedAt = new Date();
        await reset.save({ transaction });
    }
    return { account, reset };
};

export const verifyResetCode = async (body = {}) => {
    await checkResetCode(body);
    return { valid: true };
};

export const resetPassword = async ({ email, code, password } = {}) => {
    if (!isStrongPassword(password)) throw BadRequestExeption(PASSWORD_RULE);
    const newPassword = await hash(password);
    // الكود الغلط لازم يتحسب حتى لو العملية فشلت، فالتحقق برا الـ transaction اللي بتغيّر الباسورد
    await checkResetCode({ email, code });
    await sequelize.transaction(async (transaction) => {
        const { account } = await checkResetCode({ email, code }, { consume: true, transaction });
        // صاحب الإيميل أثبت إنه هو: الباسورد الجديد بيفك قفل الحساب وبيقفل كل الجلسات
        await usermodel.update({ password: newPassword, failedLoginAttempts: 0, lockedUntil: null }, { where: { id: account.id }, transaction });
        await usersessionmodel.update({ revokedAt: new Date() }, { where: { userId: account.id, revokedAt: null }, transaction });
        securityEvent("password_reset", { userId: account.id, email: account.email });
    });
    return { message: "Password updated, please log in again" };
};


export const registerDevice = async (user, { pushToken, platform } = {}) => {
    if (typeof pushToken !== "string" || !pushToken.trim() || pushToken.length > 512) {
        throw BadRequestExeption("pushToken is required");
    }
    if (!Object.values(DevicePlatformEnum).includes(platform)) {
        throw BadRequestExeption("platform must be ios or android");
    }

    let device = await userdevicemodel.findOne({ where: { pushToken } });
    let created = false;

    if (!device) {
        try {
            device = await userdevicemodel.create({ pushToken, userId: user.id, platform });
            created = true;
        } catch (error) {
            if (error.name !== "SequelizeUniqueConstraintError") throw error;
            device = await userdevicemodel.findOne({ where: { pushToken } });
        }
    }

    if (!created && (device.userId !== user.id || device.platform !== platform)) {
        device.userId = user.id;
        device.platform = platform;
        await device.save();
    }

    return { status: created ? 201 : 200, data: device };
};

export const removeDevice = async (user, deviceId) => {
    if (!isUuid(deviceId)) throw BadRequestExeption("invalid device id");

    const removed = await userdevicemodel.destroy({ where: { id: deviceId, userId: user.id } });
    if (!removed) throw NotfoundExeption("Device not found");

    return { removed: true };
};
