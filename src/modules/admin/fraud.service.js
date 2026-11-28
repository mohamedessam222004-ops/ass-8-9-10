import { Op } from "sequelize";
import { sequelize } from "../../db/connection.db.js";
import { fraudflagmodel, usermodel } from "../../db/model/index.js";
import { BadRequestExeption, NotfoundExeption } from "../../common/exceptions/error.exceptions.js";
import { isUuid } from "../../common/utils/validators.js";
import {
    FRAUD_MAX_CANCELLATIONS_PER_DAY,
    FRAUD_MAX_FAILED_PAYMENTS_PER_HOUR,
    FRAUD_MAX_NEW_CARDS_PER_DAY,
    FRAUD_MAX_REUSED_QR_SCANS_PER_HOUR,
    FRAUD_MAX_TOPUP_AMOUNT_PER_DAY,
    FRAUD_MAX_TOPUPS_PER_HOUR,
    FRAUD_SCAN_INTERVAL_MINUTES
} from "../config.js";
import { setUserStatus } from "../user/user.service.js";

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const num = (v) => Number(v ?? 0);
const select = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });

const RULES = [
    {
        rule: "repeated_payment_failures",
        description: "Many failed card payments in a short time (stolen or tested cards)",
        windowMs: HOUR,
        severity: "medium",
        threshold: FRAUD_MAX_FAILED_PAYMENTS_PER_HOUR,
        sql: `SELECT "userId", SUM(CASE WHEN status = 'approved' OR status = 'refunded' THEN GREATEST(attempts - 1, 0) ELSE attempts END) AS value,
                     COUNT(*) AS bookings
                FROM payments
               WHERE "updatedAt" >= :since AND source = 'method'
               GROUP BY "userId"
              HAVING SUM(CASE WHEN status = 'approved' OR status = 'refunded' THEN GREATEST(attempts - 1, 0) ELSE attempts END) >= :threshold`
    },
    {
        rule: "card_testing",
        description: "Many new payment cards added in one day",
        windowMs: DAY,
        severity: "high",
        threshold: FRAUD_MAX_NEW_CARDS_PER_DAY,
        sql: `SELECT "userId", COUNT(*) AS value FROM payment_methods
               WHERE "createdAt" >= :since GROUP BY "userId" HAVING COUNT(*) >= :threshold`
    },
    {
        rule: "rapid_topups",
        description: "Many wallet top-ups in one hour",
        windowMs: HOUR,
        severity: "medium",
        threshold: FRAUD_MAX_TOPUPS_PER_HOUR,
        sql: `SELECT w."userId", COUNT(*) AS value, SUM(t.amount) AS amount
                FROM wallet_transactions t JOIN wallets w ON w.id = t."walletId"
               WHERE t.reason = 'topup' AND t."createdAt" >= :since
               GROUP BY w."userId" HAVING COUNT(*) >= :threshold`
    },
    {
        rule: "large_topups",
        description: "Unusually large total wallet top-ups in one day",
        windowMs: DAY,
        severity: "high",
        threshold: FRAUD_MAX_TOPUP_AMOUNT_PER_DAY,
        sql: `SELECT w."userId", SUM(t.amount) AS value, COUNT(*) AS topups
                FROM wallet_transactions t JOIN wallets w ON w.id = t."walletId"
               WHERE t.reason = 'topup' AND t."createdAt" >= :since
               GROUP BY w."userId" HAVING SUM(t.amount) >= :threshold`
    },
    {
        rule: "booking_churn",
        description: "Many bookings cancelled in one day (seat hoarding / refund abuse)",
        windowMs: DAY,
        severity: "low",
        threshold: FRAUD_MAX_CANCELLATIONS_PER_DAY,
        sql: `SELECT p."userId", COUNT(*) AS value FROM booking_status_history h
                JOIN bookings b ON b.id = h."bookingId" JOIN passengers p ON p.id = b."passengerId"
               WHERE h."toStatus" = 'cancelled' AND h."createdAt" >= :since
               GROUP BY p."userId" HAVING COUNT(*) >= :threshold`
    },
    {
        rule: "qr_reuse",
        description: "The same QR was scanned again after it was used (screenshot shared with someone else)",
        windowMs: HOUR,
        severity: "high",
        threshold: FRAUD_MAX_REUSED_QR_SCANS_PER_HOUR,
        sql: `SELECT "userId", COUNT(*) AS value, array_agg(DISTINCT reason) AS reasons FROM (
                  SELECT p."userId", l.reason FROM ticket_qr_scan_logs l
                    JOIN tickets t ON t.id = l."ticketId" JOIN booking_segments s ON s.id = t."bookingSegmentId"
                    JOIN bookings b ON b.id = s."bookingId" JOIN passengers p ON p.id = b."passengerId"
                   WHERE l.result = 'rejected' AND l.reason IN ('already_used','already_entered','invalid_qr') AND l."createdAt" >= :since
                  UNION ALL
                  SELECT p."userId", j.reason FROM journey_pass_scans j
                    JOIN journey_passes jp ON jp.id = j."passId"
                    JOIN bookings b ON b.id = jp."bookingId" JOIN passengers p ON p.id = b."passengerId"
                   WHERE j.result = 'rejected' AND j.reason IN ('already_inside','already_completed','invalid_qr') AND j."createdAt" >= :since
              ) x GROUP BY "userId" HAVING COUNT(*) >= :threshold`
    }
];

const SEVERITY_SCORE = { low: 30, medium: 50, high: 75 };

export const raiseFlag = async ({ userId = null, rule, severity, score, details = {}, dedupeKey }) => {
    const [flag, created] = await fraudflagmodel.findOrCreate({
        where: { dedupeKey },
        defaults: { userId, rule, severity, score: score ?? SEVERITY_SCORE[severity] ?? 0, details }
    });
    return { flag, created };
};

let running = null;

export const runFraudScan = async () => {
    if (running) return running;
    running = (async () => {
        const now = Date.now();
        const created = [];
        for (const r of RULES) {
            const since = new Date(now - r.windowMs);
            const rows = await select(r.sql, { since, threshold: r.threshold });
            const bucket = Math.floor(now / r.windowMs);
            for (const row of rows) {
                if (!row.userId) continue;
                const value = num(row.value);
                const score = Math.min(100, SEVERITY_SCORE[r.severity] + Math.round(((value - r.threshold) / Math.max(r.threshold, 1)) * 25));
                const { userId, value: _v, ...extra } = row;
                const { created: isNew, flag } = await raiseFlag({
                    userId,
                    rule: r.rule,
                    severity: r.severity,
                    score,
                    details: { description: r.description, value, threshold: r.threshold, windowHours: r.windowMs / HOUR, ...extra },
                    dedupeKey: `${r.rule}:${userId}:${bucket}`
                });
                if (isNew) created.push(flag);
            }
        }
        return { checkedAt: new Date(now), rules: RULES.length, newFlags: created.length, flags: created };
    })();
    try {
        return await running;
    } finally {
        running = null;
    }
};

export const startFraudScanJob = (intervalMinutes = FRAUD_SCAN_INTERVAL_MINUTES) => {
    if (!(intervalMinutes > 0)) return () => {};
    const tick = () => runFraudScan().catch((error) => console.error("[fraud] scan failed:", error.message));
    const timer = setInterval(tick, intervalMinutes * 60000);
    timer.unref?.();
    setTimeout(tick, 10000).unref?.();
    return () => clearInterval(timer);
};

export const listFraudRules = () =>
    RULES.map(({ rule, description, severity, threshold, windowMs }) => ({ rule, description, severity, threshold, windowHours: windowMs / HOUR }))
        .concat([{ rule: "offline_conflict", description: "A QR accepted by an offline scanner was already used elsewhere", severity: "high", threshold: 1, windowHours: null }]);

const STATUSES = ["open", "reviewed", "dismissed", "actioned"];

export const listFraudFlags = async (query = {}) => {
    const where = {};
    if (query.status) {
        if (!STATUSES.includes(query.status)) throw BadRequestExeption(`status must be one of: ${STATUSES.join(", ")}`);
        where.status = query.status;
    }
    if (query.severity) {
        if (!["low", "medium", "high"].includes(query.severity)) throw BadRequestExeption("severity must be low, medium or high");
        where.severity = query.severity;
    }
    if (query.rule) where.rule = String(query.rule);
    if (query.userId) {
        if (!isUuid(query.userId)) throw BadRequestExeption("userId must be a valid id");
        where.userId = query.userId;
    }
    const limit = Math.min(Math.max(parseInt(query.limit) || 50, 1), 200);
    const page = Math.max(parseInt(query.page) || 1, 1);
    const { rows, count } = await fraudflagmodel.findAndCountAll({
        where,
        include: [{ model: usermodel, as: "user", attributes: ["id", "email", "firstName", "lastName", "isActive"] }],
        order: [["createdAt", "DESC"]],
        limit,
        offset: (page - 1) * limit
    });
    return { total: count, page, limit, flags: rows };
};

export const reviewFraudFlag = async (admin, flagId, body = {}) => {
    if (!isUuid(flagId)) throw BadRequestExeption("invalid flag id");
    const { status, note, deactivateUser } = body ?? {};
    if (!["reviewed", "dismissed", "actioned"].includes(status)) throw BadRequestExeption("status must be reviewed, dismissed or actioned");
    if (note !== undefined && (typeof note !== "string" || note.length > 500)) throw BadRequestExeption("note must be text up to 500 characters");
    if (deactivateUser !== undefined && typeof deactivateUser !== "boolean") throw BadRequestExeption("deactivateUser must be true or false");

    const flag = await fraudflagmodel.findByPk(flagId);
    if (!flag) throw NotfoundExeption("Flag not found");

    let user;
    if (deactivateUser) {
        if (!flag.userId) throw BadRequestExeption("This flag is not linked to a user");
        user = await setUserStatus(admin, flag.userId, false);
    }
    flag.status = deactivateUser ? "actioned" : status;
    flag.note = note ?? flag.note;
    flag.reviewedBy = admin.id;
    flag.reviewedAt = new Date();
    await flag.save();
    return { flag, ...(user && { user }) };
};

export const userRiskSummary = async (userId) => {
    if (!isUuid(userId)) throw BadRequestExeption("invalid user id");
    const flags = await fraudflagmodel.findAll({ where: { userId, status: { [Op.ne]: "dismissed" } }, order: [["createdAt", "DESC"]], limit: 50 });
    const open = flags.filter((f) => f.status === "open");
    return {
        userId,
        riskScore: Math.min(100, open.reduce((s, f) => Math.max(s, f.score), 0) + Math.max(0, open.length - 1) * 5),
        openFlags: open.length,
        flags
    };
};
