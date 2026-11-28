import crypto from "node:crypto";
import { Op } from "sequelize";
import { OAuth2Client } from "google-auth-library";
import {
    BadRequestExeption,
    conflictExeption,
    forbiddenExeption,
    NotfoundExeption,
    unauthorizedExeption
} from "../../common/exceptions/error.exceptions.js";
import { hash, compare, encryption, createLoginCredentials, newTokenId } from "../../common/security/index.js";
import { usermodel, usersessionmodel, userdevicemodel, passwordresetmodel, sequelize } from "../../db/model/index.js";
import {
    WEB_CLIENT_ID,
    REFRESH_TOKEN_EXPIRES_IN,
    PASSWORD_RESET_EXPIRES_IN_MINUTES,
    SESSION_MAX_AGE_DAYS
} from "../config.js";
import { providerEnum } from "../../common/enum/user.gender.js";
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

const loginUser = async ({ user, issuer, deviceInfo }) => {
    const jti = newTokenId();
    const now = new Date();
    const session = await usersessionmodel.create({
        userId: user.id,
        deviceInfo: cleanDeviceInfo(deviceInfo),
        refreshJti: jti,
        lastUsedAt: now,
        expiresAt: sessionExpiry(now)
    });

    const tokens = await createLoginCredentials({
        user,
        issuer,
        sessionId: session.id,
        jti,
        sessionExpiresAt: session.expiresAt
    });
    return { ...tokens, user };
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

    return await sequelize.transaction(async (transaction) => {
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
};

export const signupWithGmail = async ({ idToken, deviceInfo } = {}, issuer, userAgent) => {
    const { name, email, picture } = await verifyGoogleAccount(idToken);

    const existAccount = await usermodel.findOne({ where: { email } });
    if (existAccount) {
        if (existAccount.provider !== providerEnum.GOOGLE) {
            throw conflictExeption("Email exists with another provider");
        }
        if (existAccount.isActive === false) throw forbiddenExeption("Account is deactivated");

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

    return { status: 201, data: await loginUser({ user, issuer, deviceInfo: deviceInfo ?? userAgent }) };
};

export const login = async (body = {}, issuer, userAgent) => {
    const { email, password, deviceInfo } = body ?? {};
    if (typeof email !== "string" || !email.trim()) throw BadRequestExeption("email is required");
    if (typeof password !== "string" || !password) throw BadRequestExeption("password is required");

    const account = await usermodel.findOne({ where: { email, provider: providerEnum.SYSTEM } });

    const match = await compare(password, account?.password ?? DUMMY_HASH).catch(() => false);
    if (!account || !match) throw unauthorizedExeption("Invalid email or password");

    if (account.isActive === false) throw forbiddenExeption("Account is deactivated");

    return await loginUser({ user: account, issuer, deviceInfo: deviceInfo ?? userAgent });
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
    if (!(await compare(oldPassword, account.password).catch(() => false))) {
        throw BadRequestExeption("Old password is incorrect");
    }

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

export const forgotPassword = async ({ email } = {}) => {
    if (!isEmail(email)) throw BadRequestExeption("a valid email is required");

    const response = { message: "If an account exists for this email, a reset token has been sent" };

    const account = await usermodel.findOne({ where: { email, provider: providerEnum.SYSTEM } });
    if (!account || account.isActive === false) return response;

    const token = crypto.randomBytes(32).toString("hex");

    await sequelize.transaction(async (transaction) => {
        await passwordresetmodel.update(
            { usedAt: new Date() },
            { where: { userId: account.id, usedAt: null }, transaction }
        );
        await passwordresetmodel.create(
            {
                userId: account.id,
                tokenHash: sha256(token),
                expiresAt: new Date(Date.now() + PASSWORD_RESET_EXPIRES_IN_MINUTES * 60000)
            },
            { transaction }
        );
    });

    await sendPasswordResetEmail({ email: account.email, token });
    return response;
};

export const resetPassword = async ({ token, password } = {}) => {
    if (typeof token !== "string" || !/^[0-9a-f]{64}$/i.test(token)) throw BadRequestExeption("Invalid or expired reset token");
    if (!isStrongPassword(password)) throw BadRequestExeption(PASSWORD_RULE);

    const reset = await passwordresetmodel.findOne({
        where: { tokenHash: sha256(token), usedAt: null, expiresAt: { [Op.gt]: new Date() } }
    });
    if (!reset) throw BadRequestExeption("Invalid or expired reset token");

    const newPassword = await hash(password);

    await sequelize.transaction(async (transaction) => {
        const [claimed] = await passwordresetmodel.update(
            { usedAt: new Date() },
            { where: { id: reset.id, usedAt: null }, transaction }
        );
        if (!claimed) throw BadRequestExeption("Invalid or expired reset token");

        await usermodel.update({ password: newPassword }, { where: { id: reset.userId }, transaction });
        await usersessionmodel.update(
            { revokedAt: new Date() },
            { where: { userId: reset.userId, revokedAt: null }, transaction }
        );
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
