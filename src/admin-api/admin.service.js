import { sequelize } from "../db/connection.db.js";
import { fraudflagmodel, usermodel } from "../db/model/index.js";
import { BadRequestExeption, forbiddenExeption, NotfoundExeption } from "../common/exceptions/error.exceptions.js";
import { isUuid } from "../common/utils/validators.js";
import { RoleEnum } from "../common/enum/user.gender.js";
import { dailyReport, overviewReport, parseRange, routesReport } from "../modules/admin/reports.service.js";
import { setUserStatus } from "../modules/user/user.service.js";
import { profileStatus } from "../modules/user/profile.service.js";
import { loyaltySummary } from "../modules/payment/loyalty.core.js";

// =====================================================================
// بيانات لوحة الأدمن: نظرة عامة، العملاء، الرحلات، المدفوعات، والبلوك.
// =====================================================================

const select = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });
const num = (v) => Number(v ?? 0);
const round2 = (n) => Math.round(num(n) * 100) / 100;
const paging = (query, def = 20) => {
    const limit = Math.min(Math.max(parseInt(query.limit) || def, 1), 100);
    const page = Math.max(parseInt(query.page) || 1, 1);
    return { limit, page, offset: (page - 1) * limit };
};
const like = (q) => `%${String(q).trim().replace(/[%_\\]/g, "\\$&")}%`;

// ---------------------------------------------------------------- نظرة عامة
// "كام واحد بيستخدم التطبيق": نشط = عمل تسجيل دخول أو استخدم التوكن أو حجز في الفترة
export const overview = async (query = {}) => {
    const { from, to } = parseRange(query);
    const [base, daily, routes, [users], [trips]] = await Promise.all([
        overviewReport(query),
        dailyReport(query),
        routesReport({ ...query, limit: 5 }),
        select(`
            WITH activity AS (
                SELECT "userId", COALESCE("lastUsedAt", "createdAt") AS at FROM user_sessions
                UNION ALL
                SELECT p."userId", b."createdAt" FROM bookings b JOIN passengers p ON p.id = b."passengerId"
            )
            SELECT (SELECT COUNT(*) FROM users WHERE role = 0) AS customers,
                   (SELECT COUNT(*) FROM users WHERE role = 0 AND "isActive" = false) AS blocked,
                   (SELECT COUNT(*) FROM users WHERE role = 0 AND "createdAt" BETWEEN :from AND :to) AS "newCustomers",
                   (SELECT COUNT(*) FROM users WHERE role = 0 AND "nationalIdHash" IS NOT NULL) AS verified,
                   COUNT(DISTINCT a."userId") FILTER (WHERE a.at >= now() - interval '1 day') AS "activeToday",
                   COUNT(DISTINCT a."userId") FILTER (WHERE a.at >= now() - interval '7 days') AS "active7d",
                   COUNT(DISTINCT a."userId") FILTER (WHERE a.at >= now() - interval '30 days') AS "active30d",
                   COUNT(DISTINCT a."userId") FILTER (WHERE a.at BETWEEN :from AND :to) AS "activeInRange"
              FROM activity a JOIN users u ON u.id = a."userId" AND u.role = 0`, { from, to }),
        select(`SELECT COUNT(*) FILTER (WHERE status = 'completed') AS completed,
                       COUNT(*) FILTER (WHERE status = 'confirmed') AS upcoming,
                       COUNT(*) FILTER (WHERE status = 'cancelled') AS cancelled
                  FROM bookings WHERE "createdAt" BETWEEN :from AND :to`, { from, to })
    ]);
    return {
        range: { from, to },
        users: {
            customers: num(users.customers), blocked: num(users.blocked), newCustomers: num(users.newCustomers), verified: num(users.verified),
            activeToday: num(users.activeToday), active7d: num(users.active7d), active30d: num(users.active30d), activeInRange: num(users.activeInRange)
        },
        trips: { completed: num(trips.completed), upcoming: num(trips.upcoming), cancelled: num(trips.cancelled) },
        revenue: base.revenue,
        bookings: base.bookings,
        payments: base.payments,
        tickets: base.tickets,
        scans: base.scans,
        reviews: base.reviews,
        fraud: base.fraud,
        daily: daily.days,
        topRoutes: routes.routes
    };
};

// ---------------------------------------------------------------- العملاء
const SORTS = {
    recent: `u."createdAt" DESC`,
    active: `"lastActiveAt" DESC NULLS LAST`,
    spent: `spent DESC`,
    bookings: `bookings DESC`,
    name: `u."firstName" ASC, u."lastName" ASC`
};

export const listCustomers = async (query = {}) => {
    const { limit, page, offset } = paging(query);
    const where = [`u.role = 0`];
    const rep = { limit, offset };
    if (query.q) { where.push(`(u.email ILIKE :q OR u."firstName" ILIKE :q OR u."lastName" ILIKE :q OR (u."firstName" || ' ' || u."lastName") ILIKE :q OR u."nationalIdLast4" = :q4)`); rep.q = like(query.q); rep.q4 = String(query.q).trim().slice(-4); }
    if (query.status === "blocked") where.push(`u."isActive" = false`);
    else if (query.status === "active") where.push(`u."isActive" = true`);
    else if (query.status) throw BadRequestExeption("status must be active or blocked");
    if (query.verified === "true") where.push(`u."nationalIdHash" IS NOT NULL`);
    if (query.verified === "false") where.push(`u."nationalIdHash" IS NULL`);
    const order = SORTS[query.sort] ?? SORTS.recent;
    const whereSql = where.join(" AND ");

    const [rows, [{ total }]] = await Promise.all([
        select(`
            SELECT u.id, u.email, u."firstName", u."lastName", u."isActive", u."createdAt", u.provider, u."DOB",
                   u."nationalIdLast4", (u."nationalIdHash" IS NOT NULL) AS verified,
                   COALESCE(p."loyaltyPoints", 0) AS points, COALESCE(w.balance, 0) AS balance,
                   (SELECT COUNT(*) FROM bookings b WHERE b."passengerId" = p.id AND b.status IN ('confirmed','completed')) AS bookings,
                   (SELECT COUNT(*) FROM bookings b WHERE b."passengerId" = p.id AND b.status = 'completed') AS completed,
                   (SELECT COALESCE(SUM(amount), 0) FROM payments x WHERE x."userId" = u.id AND x.status = 'approved') AS spent,
                   (SELECT MAX(COALESCE(s."lastUsedAt", s."createdAt")) FROM user_sessions s WHERE s."userId" = u.id) AS "lastActiveAt",
                   (SELECT COUNT(*) FROM fraud_flags f WHERE f."userId" = u.id AND f.status = 'open') AS "openFlags"
              FROM users u
              LEFT JOIN passengers p ON p."userId" = u.id
              LEFT JOIN wallets w ON w."userId" = u.id AND w.currency = 'EGP'
             WHERE ${whereSql}
             ORDER BY ${order}
             LIMIT :limit OFFSET :offset`, rep),
        select(`SELECT COUNT(*) AS total FROM users u WHERE ${whereSql}`, rep)
    ]);
    return {
        total: num(total), page, limit,
        customers: rows.map((r) => ({
            id: r.id, email: r.email, name: `${r.firstName} ${r.lastName}`.replace(/_+/g, "").trim(), isActive: r.isActive,
            createdAt: r.createdAt, provider: r.provider === 1 ? "google" : "email", verified: r.verified,
            nationalId: r.nationalIdLast4 ? `**********${r.nationalIdLast4}` : null,
            points: num(r.points), balance: round2(r.balance), bookings: num(r.bookings), completedTrips: num(r.completed),
            spent: round2(r.spent), lastActiveAt: r.lastActiveAt, openFlags: num(r.openFlags)
        }))
    };
};

export const getCustomer = async (id) => {
    if (!isUuid(id)) throw BadRequestExeption("invalid customer id");
    const user = await usermodel.findByPk(id);
    if (!user || user.role !== RoleEnum.USER) throw NotfoundExeption("Customer not found");
    const [profile, loyalty, bookings, payments, [sessions], flags] = await Promise.all([
        profileStatus(user),
        loyaltySummary(user),
        tripsQuery({ status: "all", userId: id, limit: 10 }),
        paymentsQuery({ userId: id, limit: 10 }),
        select(`SELECT COUNT(*) FILTER (WHERE "revokedAt" IS NULL AND "expiresAt" > now()) AS active, MAX(COALESCE("lastUsedAt", "createdAt")) AS "lastActiveAt" FROM user_sessions WHERE "userId" = :id`, { id }),
        fraudflagmodel.findAll({ where: { userId: id }, order: [["createdAt", "DESC"]], limit: 10 })
    ]);
    const [wallet] = await select(`SELECT balance FROM wallets WHERE "userId" = :id AND currency = 'EGP'`, { id });
    return {
        customer: {
            id: user.id, email: user.email, name: `${user.firstName} ${user.lastName}`.replace(/_+/g, "").trim(), isActive: user.isActive,
            provider: user.provider === 1 ? "google" : "email", createdAt: user.createdAt,
            lastActiveAt: sessions.lastActiveAt, activeSessions: num(sessions.active), balance: round2(wallet?.balance)
        },
        profile, loyalty, bookings: bookings.trips, payments: payments.payments, fraudFlags: flags
    };
};

// بلوك / فك البلوك: البلوك بيقفل كل جلسات العميل على طول
export const setBlocked = async (admin, id, body = {}) => {
    if (typeof body.blocked !== "boolean") throw BadRequestExeption("blocked must be true or false");
    if (!isUuid(id)) throw BadRequestExeption("invalid customer id");
    const user = await usermodel.findByPk(id);
    if (!user) throw NotfoundExeption("Customer not found");
    if (user.role === RoleEnum.ADMIN) forbiddenExeption("Admin accounts cannot be blocked from this panel");
    const account = await setUserStatus(admin, id, !body.blocked);
    return { id: account.id, email: account.email, isActive: account.isActive };
};

// ---------------------------------------------------------------- الرحلات
const TRIP_STATUSES = ["completed", "confirmed", "cancelled", "pending", "expired", "all"];

const tripsQuery = async (query = {}) => {
    const status = query.status ?? "completed";
    if (!TRIP_STATUSES.includes(status)) throw BadRequestExeption(`status must be one of: ${TRIP_STATUSES.join(", ")}`);
    const { limit, page, offset } = paging(query);
    const where = [];
    const rep = { limit, offset };
    if (status !== "all") { where.push(`b.status = :status`); rep.status = status; }
    if (query.userId) { where.push(`u.id = :userId`); rep.userId = query.userId; }
    if (query.from || query.to) { const { from, to } = parseRange(query); where.push(`b."createdAt" BETWEEN :from AND :to`); Object.assign(rep, { from, to }); }
    if (query.q) { where.push(`(u.email ILIKE :q OR (u."firstName" || ' ' || u."lastName") ILIKE :q)`); rep.q = like(query.q); }
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const fromSql = `FROM bookings b JOIN passengers p ON p.id = b."passengerId" JOIN users u ON u.id = p."userId"`;
    const [rows, [{ total }]] = await Promise.all([
        select(`
            SELECT b.id, b.status, b."totalCost", b."createdAt", u.id AS "userId", u.email, u."firstName", u."lastName",
                   pay.status AS "paymentStatus", pay."methodLabel", pay.source,
                   COALESCE(jp."completedAt", (SELECT MAX(h."createdAt") FROM booking_status_history h WHERE h."bookingId" = b.id AND h."toStatus" = 'completed')) AS "completedAt",
                   (SELECT json_agg(json_build_object('from', COALESCE(st."boardName", r.name_en), 'to', st."alightName", 'route', r.name_en, 'type', r.transport_type, 'at', st."plannedBoardAt", 'price', s.price) ORDER BY s.position)
                      FROM booking_segments s LEFT JOIN booking_segment_stops st ON st."bookingSegmentId" = s.id LEFT JOIN routes r ON r.id = s."routeId"
                     WHERE s."bookingId" = b.id) AS legs
              ${fromSql}
              LEFT JOIN payments pay ON pay."bookingId" = b.id
              LEFT JOIN journey_passes jp ON jp."bookingId" = b.id
              ${whereSql}
             ORDER BY b."createdAt" DESC
             LIMIT :limit OFFSET :offset`, rep),
        select(`SELECT COUNT(*) AS total ${fromSql} ${whereSql}`, rep)
    ]);
    return {
        total: num(total), page, limit,
        trips: rows.map((r) => ({
            id: r.id, status: r.status, totalCost: round2(r.totalCost), createdAt: r.createdAt, completedAt: r.completedAt,
            customer: { id: r.userId, email: r.email, name: `${r.firstName} ${r.lastName}`.replace(/_+/g, "").trim() },
            payment: r.paymentStatus ? { status: r.paymentStatus, source: r.source, method: r.methodLabel } : null,
            legs: (r.legs ?? []).map((l) => ({ ...l, price: round2(l.price) }))
        }))
    };
};
export const listTrips = (query) => tripsQuery(query);

// ---------------------------------------------------------------- المدفوعات
const PAY_STATUSES = ["approved", "rejected", "pending", "refunded"];

const paymentsQuery = async (query = {}) => {
    const { limit, page, offset } = paging(query);
    const where = [];
    const rep = { limit, offset };
    if (query.status) {
        if (!PAY_STATUSES.includes(query.status)) throw BadRequestExeption(`status must be one of: ${PAY_STATUSES.join(", ")}`);
        where.push(`x.status = :status`); rep.status = query.status;
    }
    if (query.source) {
        if (!["wallet", "method"].includes(query.source)) throw BadRequestExeption("source must be wallet or method");
        where.push(`x.source = :source`); rep.source = query.source;
    }
    if (query.userId) { where.push(`x."userId" = :userId`); rep.userId = query.userId; }
    if (query.from || query.to) { const { from, to } = parseRange(query); where.push(`x."createdAt" BETWEEN :from AND :to`); Object.assign(rep, { from, to }); }
    if (query.q) { where.push(`(u.email ILIKE :q OR x."methodLabel" ILIKE :q OR x."gatewayRef" ILIKE :q OR (u."firstName" || ' ' || u."lastName") ILIKE :q)`); rep.q = like(query.q); }
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const fromSql = `FROM payments x JOIN users u ON u.id = x."userId"`;
    const [rows, [{ total }], summary] = await Promise.all([
        select(`SELECT x.id, x."bookingId", x.amount, x.currency, x.status, x.source, x."methodLabel", x."gatewayRef", x."failureReason", x.attempts,
                       x."paidAt", x."refundedAt", x."createdAt", u.id AS "userId", u.email, u."firstName", u."lastName"
                  ${fromSql} ${whereSql} ORDER BY x."createdAt" DESC LIMIT :limit OFFSET :offset`, rep),
        select(`SELECT COUNT(*) AS total ${fromSql} ${whereSql}`, rep),
        select(`SELECT x.status, COUNT(*) AS count, COALESCE(SUM(x.amount), 0) AS amount ${fromSql} ${whereSql} GROUP BY x.status`, rep)
    ]);
    return {
        total: num(total), page, limit,
        summary: Object.fromEntries(summary.map((s) => [s.status, { count: num(s.count), amount: round2(s.amount) }])),
        payments: rows.map((r) => ({
            id: r.id, bookingId: r.bookingId, amount: round2(r.amount), currency: r.currency, status: r.status, source: r.source,
            method: r.methodLabel, gatewayRef: r.gatewayRef, failureReason: r.failureReason, attempts: r.attempts,
            paidAt: r.paidAt, refundedAt: r.refundedAt, createdAt: r.createdAt,
            customer: { id: r.userId, email: r.email, name: `${r.firstName} ${r.lastName}`.replace(/_+/g, "").trim() }
        }))
    };
};
export const listPayments = (query) => paymentsQuery(query);
