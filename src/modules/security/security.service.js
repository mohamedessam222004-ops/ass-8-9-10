import { Op } from "sequelize";
import { securityeventmodel, usermodel } from "../../db/model/index.js";
import { setSecurityEventSink, securityEvent } from "../../common/security/audit.security.js";
import { applicationExeption, BadRequestExeption } from "../../common/exceptions/error.exceptions.js";
import { isUuid } from "../../common/utils/validators.js";
import { LOGIN_LOCK_MINUTES, LOGIN_MAX_ATTEMPTS, SUSPICIOUS_FAILED_LOGINS_PER_IP } from "../config.js";
import { raiseFlag } from "../admin/fraud.service.js";
import { notify } from "../notification/notification.service.js";

// =====================================================================
// مراقبة النشاط المشبوه + قفل الحساب بعد المحاولات الغلط
// =====================================================================

const WINDOW_MS = 15 * 60 * 1000;
const bucket = () => Math.floor(Date.now() / WINDOW_MS);

// كل حدث بيتسجل في security_events، وبعض الأحداث بتعمل تنبيه (fraud flag) يظهر للأدمن في "كشف التلاعب"
setSecurityEventSink(async (event) => {
    await securityeventmodel.create(event);

    if (event.type === "login_failed" && event.ip) {
        const recent = await securityeventmodel.count({
            where: { type: { [Op.in]: ["login_failed", "mfa_failed"] }, ip: event.ip, createdAt: { [Op.gte]: new Date(Date.now() - WINDOW_MS) } }
        });
        if (recent >= SUSPICIOUS_FAILED_LOGINS_PER_IP) {
            const emails = await securityeventmodel.count({
                where: { type: "login_failed", ip: event.ip, createdAt: { [Op.gte]: new Date(Date.now() - WINDOW_MS) } },
                distinct: true, col: "email"
            });
            await raiseFlag({
                rule: "suspicious_login_ip", severity: "high",
                details: { ip: event.ip, failedAttempts: recent, distinctEmails: emails, windowMinutes: 15 },
                dedupeKey: `suspicious_login_ip:${event.ip}:${bucket()}`
            });
        }
    }
    if (event.type === "account_locked") {
        await raiseFlag({
            userId: event.userId, rule: "account_locked", severity: event.details?.admin ? "high" : "medium",
            details: { ip: event.ip, reason: event.details?.reason, lockedMinutes: LOGIN_LOCK_MINUTES },
            dedupeKey: `account_locked:${event.userId}:${bucket()}`
        });
    }
    if (event.type === "refresh_token_reused") {
        await raiseFlag({
            userId: event.userId, rule: "refresh_token_reused", severity: "high",
            details: { ip: event.ip, sessionId: event.details?.sessionId },
            dedupeKey: `refresh_token_reused:${event.details?.sessionId ?? event.userId}`
        });
    }
});

export const SECURITY_RULES = [
    { rule: "suspicious_login_ip", description: `${SUSPICIOUS_FAILED_LOGINS_PER_IP}+ failed sign-ins from one IP in 15 minutes (password guessing)`, severity: "high", threshold: SUSPICIOUS_FAILED_LOGINS_PER_IP, windowHours: 0.25 },
    { rule: "account_locked", description: `An account was locked after ${LOGIN_MAX_ATTEMPTS} wrong passwords or codes`, severity: "medium", threshold: LOGIN_MAX_ATTEMPTS, windowHours: null },
    { rule: "refresh_token_reused", description: "An old refresh token was used again (stolen token); the session was closed", severity: "high", threshold: 1, windowHours: null }
];

const lockedError = (until) => {
    const retryAfter = Math.max(Math.ceil((new Date(until).getTime() - Date.now()) / 1000), 1);
    return applicationExeption({
        Message: `Too many wrong attempts. Try again in ${Math.ceil(retryAfter / 60)} minute(s)`,
        options: { cause: { status: 429, isses: { code: "account_locked", retryAfter, lockedUntil: new Date(until).toISOString() } } }
    });
};

// قبل التحقق من الباسورد: لو الحساب مقفول مفيش تحقق خالص
export const assertNotLocked = (account) => {
    if (account?.lockedUntil && new Date(account.lockedUntil) > new Date()) throw lockedError(account.lockedUntil);
};

// محاولة غلط (باسورد أو كود): بعد LOGIN_MAX_ATTEMPTS الحساب بيتقفل LOGIN_LOCK_MINUTES دقيقة. الزيادة atomic في الداتابيز
export const registerFailedAttempt = async (account, reason) => {
    const [, [updated]] = await usermodel.update(
        { failedLoginAttempts: usermodel.sequelize.literal('"failedLoginAttempts" + 1') },
        { where: { id: account.id }, returning: ["failedLoginAttempts"], validate: false }
    );
    const attempts = updated?.failedLoginAttempts ?? (account.failedLoginAttempts ?? 0) + 1;
    securityEvent(reason === "mfa" ? "mfa_failed" : "login_failed", { userId: account.id, email: account.email, details: { attempts } });

    if (attempts >= LOGIN_MAX_ATTEMPTS) {
        const until = new Date(Date.now() + LOGIN_LOCK_MINUTES * 60 * 1000);
        await usermodel.update({ failedLoginAttempts: 0, lockedUntil: until }, { where: { id: account.id }, validate: false });
        securityEvent("account_locked", { userId: account.id, email: account.email, details: { reason, admin: account.role === 1, until } });
        notify({
            userId: account.id, type: "security", title: "Your account was locked for a while",
            body: `${LOGIN_MAX_ATTEMPTS} wrong sign-in attempts. You can try again after ${LOGIN_LOCK_MINUTES} minutes. If this wasn't you, change your password.`,
            data: { lockedMinutes: LOGIN_LOCK_MINUTES }
        });
        throw lockedError(until);
    }
    return { attemptsLeft: LOGIN_MAX_ATTEMPTS - attempts };
};

export const clearFailedAttempts = async (account) => {
    if (account.failedLoginAttempts || account.lockedUntil) {
        await usermodel.update({ failedLoginAttempts: 0, lockedUntil: null }, { where: { id: account.id }, validate: false });
    }
};

// ---------------------------------------------------------------- عرض السجل للأدمن
export const listSecurityEvents = async (query = {}) => {
    const limit = Math.min(Math.max(parseInt(query.limit ?? "50") || 50, 1), 200);
    const page = Math.max(parseInt(query.page ?? "1") || 1, 1);
    const where = {};
    if (query.type) {
        if (typeof query.type !== "string" || !/^[a-z_]{2,40}$/.test(query.type)) throw BadRequestExeption("invalid type");
        where.type = query.type;
    }
    if (query.userId) {
        if (!isUuid(query.userId)) throw BadRequestExeption("invalid userId");
        where.userId = query.userId;
    }
    if (query.ip) where.ip = String(query.ip).slice(0, 64);
    const { rows, count } = await securityeventmodel.findAndCountAll({ where, order: [["createdAt", "DESC"]], limit, offset: (page - 1) * limit });
    return { events: rows, total: count, page, limit };
};
