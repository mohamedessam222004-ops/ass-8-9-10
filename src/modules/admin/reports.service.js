import { sequelize } from "../../db/connection.db.js";
import { BadRequestExeption } from "../../common/exceptions/error.exceptions.js";

const DAY = 24 * 3600 * 1000;
const TZ = "Africa/Cairo";
const num = (v) => (v === null || v === undefined ? 0 : Number(v));
const round2 = (n) => Math.round(num(n) * 100) / 100;
const pct = (part, whole) => (whole ? round2((part / whole) * 100) : 0);

export const parseRange = (query = {}) => {
    const to = query.to ? new Date(query.to) : new Date();
    const from = query.from ? new Date(query.from) : new Date(to.getTime() - 30 * DAY);
    if (Number.isNaN(to.getTime()) || Number.isNaN(from.getTime())) throw BadRequestExeption("from and to must be valid dates");
    if (query.to && /^\d{4}-\d{2}-\d{2}$/.test(String(query.to))) to.setTime(to.getTime() + DAY - 1);
    if (from > to) throw BadRequestExeption("from must be before to");
    if (to - from > 366 * DAY) throw BadRequestExeption("The range can be at most 366 days");
    return { from, to };
};

const limitOf = (query, def = 10, max = 100) => Math.min(Math.max(parseInt(query.limit) || def, 1), max);
const select = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });

export const overviewReport = async (query = {}) => {
    const { from, to } = parseRange(query);
    const r = { from, to };

    const [[users], bookingRows, [money], paymentRows, [tickets], [scans], [reviews], [wallet], [fraud]] = await Promise.all([
        select(`SELECT COUNT(*) AS total,
                       COUNT(*) FILTER (WHERE "createdAt" BETWEEN :from AND :to) AS "new",
                       COUNT(*) FILTER (WHERE "isActive" = false) AS deactivated,
                       (SELECT COUNT(DISTINCT p."userId") FROM bookings b JOIN passengers p ON p.id = b."passengerId"
                         WHERE b."createdAt" BETWEEN :from AND :to) AS "activeBookers"
                  FROM users`, r),
        select(`SELECT status, COUNT(*) AS count, COALESCE(SUM("totalCost"), 0) AS value
                  FROM bookings WHERE "createdAt" BETWEEN :from AND :to GROUP BY status`, r),
        select(`SELECT COALESCE(SUM(amount) FILTER (WHERE "paidAt" BETWEEN :from AND :to AND status IN ('approved','refunded')), 0) AS gross,
                       COALESCE(SUM(amount) FILTER (WHERE "refundedAt" BETWEEN :from AND :to), 0) AS refunds,
                       COUNT(*) FILTER (WHERE "paidAt" BETWEEN :from AND :to AND status IN ('approved','refunded')) AS "paidCount"
                  FROM payments`, r),
        select(`SELECT source, status, COUNT(*) AS count, COALESCE(SUM(amount), 0) AS amount
                  FROM payments WHERE "createdAt" BETWEEN :from AND :to GROUP BY source, status ORDER BY source, status`, r),
        select(`SELECT COUNT(*) AS issued,
                       COUNT(*) FILTER (WHERE status = 'used') AS used,
                       COUNT(*) FILTER (WHERE status = 'expired') AS expired,
                       COUNT(*) FILTER (WHERE status = 'cancelled') AS cancelled
                  FROM tickets WHERE "issuedAt" BETWEEN :from AND :to`, r),
        select(`SELECT COUNT(*) FILTER (WHERE result = 'accepted') AS accepted, COUNT(*) FILTER (WHERE result = 'rejected') AS rejected
                  FROM (SELECT result FROM ticket_qr_scan_logs WHERE "createdAt" BETWEEN :from AND :to
                        UNION ALL SELECT result FROM journey_pass_scans WHERE "createdAt" BETWEEN :from AND :to) s`, r),
        select(`SELECT COUNT(*) AS count, ROUND(AVG(rating)::numeric, 2) AS average FROM trip_reviews WHERE "createdAt" BETWEEN :from AND :to`, r),
        select(`SELECT COALESCE(SUM(amount) FILTER (WHERE reason = 'topup'), 0) AS topups, COUNT(*) FILTER (WHERE reason = 'topup') AS "topupCount"
                  FROM wallet_transactions WHERE "createdAt" BETWEEN :from AND :to`, r),
        select(`SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE status = 'open') AS open,
                       COUNT(*) FILTER (WHERE status = 'open' AND severity = 'high') AS "openHigh"
                  FROM fraud_flags WHERE "createdAt" BETWEEN :from AND :to`, r)
    ]);

    const byStatus = Object.fromEntries(bookingRows.map((b) => [b.status, { count: num(b.count), value: round2(b.value) }]));
    const totalBookings = bookingRows.reduce((s, b) => s + num(b.count), 0);
    const paidBookings = num(byStatus.confirmed?.count) + num(byStatus.completed?.count);
    const gross = round2(money.gross);
    const refunds = round2(money.refunds);
    const accepted = num(scans.accepted);
    const rejected = num(scans.rejected);

    return {
        range: { from, to },
        users: { total: num(users.total), new: num(users.new), deactivated: num(users.deactivated), activeBookers: num(users.activeBookers) },
        bookings: {
            total: totalBookings,
            byStatus,
            conversionRate: pct(paidBookings, totalBookings),
            cancellationRate: pct(num(byStatus.cancelled?.count), totalBookings)
        },
        revenue: {
            currency: "EGP",
            gross,
            refunds,
            net: round2(gross - refunds),
            paidBookings: num(money.paidCount),
            averageTicket: num(money.paidCount) ? round2(gross / num(money.paidCount)) : 0,
            walletTopups: round2(wallet.topups),
            walletTopupCount: num(wallet.topupCount)
        },
        payments: paymentRows.map((p) => ({ source: p.source, status: p.status, count: num(p.count), amount: round2(p.amount) })),
        tickets: { issued: num(tickets.issued), used: num(tickets.used), expired: num(tickets.expired), cancelled: num(tickets.cancelled) },
        scans: { accepted, rejected, rejectionRate: pct(rejected, accepted + rejected) },
        reviews: { count: num(reviews.count), averageRating: reviews.average === null ? null : Number(reviews.average) },
        fraud: { flags: num(fraud.total), open: num(fraud.open), openHigh: num(fraud.openHigh) }
    };
};

export const dailyReport = async (query = {}) => {
    const { from, to } = parseRange(query);
    const rows = await select(
        `WITH days AS (
             SELECT generate_series(date_trunc('day', (:from)::timestamptz AT TIME ZONE '${TZ}'),
                                    date_trunc('day', (:to)::timestamptz AT TIME ZONE '${TZ}'), interval '1 day')::date AS day
         ),
         b AS (SELECT ("createdAt" AT TIME ZONE '${TZ}')::date AS day, COUNT(*) AS bookings,
                      COUNT(*) FILTER (WHERE status IN ('confirmed','completed')) AS paid,
                      COUNT(*) FILTER (WHERE status = 'cancelled') AS cancelled
                 FROM bookings WHERE "createdAt" BETWEEN :from AND :to GROUP BY 1),
         p AS (SELECT ("paidAt" AT TIME ZONE '${TZ}')::date AS day, SUM(amount) AS revenue
                 FROM payments WHERE "paidAt" BETWEEN :from AND :to AND status IN ('approved','refunded') GROUP BY 1),
         rf AS (SELECT ("refundedAt" AT TIME ZONE '${TZ}')::date AS day, SUM(amount) AS refunds
                  FROM payments WHERE "refundedAt" BETWEEN :from AND :to GROUP BY 1),
         u AS (SELECT ("createdAt" AT TIME ZONE '${TZ}')::date AS day, COUNT(*) AS "newUsers"
                 FROM users WHERE "createdAt" BETWEEN :from AND :to GROUP BY 1),
         s AS (SELECT ("createdAt" AT TIME ZONE '${TZ}')::date AS day, COUNT(*) AS scans
                 FROM (SELECT "createdAt" FROM ticket_qr_scan_logs WHERE "createdAt" BETWEEN :from AND :to AND result = 'accepted'
                       UNION ALL SELECT "createdAt" FROM journey_pass_scans WHERE "createdAt" BETWEEN :from AND :to AND result = 'accepted') x
                GROUP BY 1)
         SELECT to_char(days.day, 'YYYY-MM-DD') AS date, COALESCE(b.bookings, 0) AS bookings, COALESCE(b.paid, 0) AS "paidBookings",
                COALESCE(b.cancelled, 0) AS cancelled, COALESCE(p.revenue, 0) AS revenue, COALESCE(rf.refunds, 0) AS refunds,
                COALESCE(u."newUsers", 0) AS "newUsers", COALESCE(s.scans, 0) AS "acceptedScans"
           FROM days LEFT JOIN b USING (day) LEFT JOIN p USING (day) LEFT JOIN rf USING (day) LEFT JOIN u USING (day) LEFT JOIN s USING (day)
          ORDER BY days.day`,
        { from, to }
    );
    return {
        range: { from, to },
        timezone: TZ,
        days: rows.map((d) => ({
            date: d.date,
            bookings: num(d.bookings),
            paidBookings: num(d.paidBookings),
            cancelled: num(d.cancelled),
            revenue: round2(d.revenue),
            refunds: round2(d.refunds),
            netRevenue: round2(num(d.revenue) - num(d.refunds)),
            newUsers: num(d.newUsers),
            acceptedScans: num(d.acceptedScans)
        }))
    };
};

export const routesReport = async (query = {}) => {
    const { from, to } = parseRange(query);
    const limit = limitOf(query);
    const base = `FROM booking_segments s
                  JOIN bookings b ON b.id = s."bookingId" AND b.status IN ('confirmed','completed')
                  JOIN routes r ON r.id = s."routeId"
                 WHERE b."createdAt" BETWEEN :from AND :to`;
    const [routes, ratings, types] = await Promise.all([
        select(`SELECT r.id, r.name_en AS name, r.name_ar AS "nameAr", r.transport_type AS "transportType",
                       COUNT(*) AS segments, COUNT(DISTINCT s."bookingId") AS bookings, COALESCE(SUM(s.price), 0) AS revenue
                  ${base} GROUP BY r.id ORDER BY segments DESC, revenue DESC LIMIT :limit`, { from, to, limit }),
        select(`SELECT x."routeId", ROUND(AVG(rv.rating)::numeric, 2) AS average, COUNT(*) AS reviews
                  FROM (SELECT DISTINCT s."bookingId", s."routeId" ${base}) x
                  JOIN trip_reviews rv ON rv."bookingId" = x."bookingId"
                 GROUP BY x."routeId"`, { from, to }),
        select(`SELECT r.transport_type AS "transportType", COUNT(*) AS segments, COALESCE(SUM(s.price), 0) AS revenue
                  ${base} GROUP BY r.transport_type ORDER BY segments DESC`, { from, to })
    ]);
    const ratingByRoute = new Map(ratings.map((x) => [Number(x.routeId), x]));
    return {
        range: { from, to },
        routes: routes.map((x) => {
            const rating = ratingByRoute.get(Number(x.id));
            return {
                id: x.id, name: x.name, nameAr: x.nameAr, transportType: x.transportType,
                segments: num(x.segments), bookings: num(x.bookings), revenue: round2(x.revenue),
                averageRating: rating ? Number(rating.average) : null, reviews: num(rating?.reviews)
            };
        }),
        byTransportType: types.map((t) => ({ transportType: t.transportType, segments: num(t.segments), revenue: round2(t.revenue) }))
    };
};

export const stationsReport = async (query = {}) => {
    const { from, to } = parseRange(query);
    const limit = limitOf(query);
    const base = `FROM booking_segment_stops st
                  JOIN booking_segments s ON s.id = st."bookingSegmentId"
                  JOIN bookings b ON b.id = s."bookingId" AND b.status IN ('confirmed','completed')
                 WHERE b."createdAt" BETWEEN :from AND :to`;
    const [boarding, alighting, hours] = await Promise.all([
        select(`SELECT st."boardStationId" AS "stationId", st."boardName" AS name, COUNT(*) AS count ${base} GROUP BY 1, 2 ORDER BY count DESC LIMIT :limit`, { from, to, limit }),
        select(`SELECT st."alightStationId" AS "stationId", st."alightName" AS name, COUNT(*) AS count ${base} GROUP BY 1, 2 ORDER BY count DESC LIMIT :limit`, { from, to, limit }),
        select(`SELECT EXTRACT(HOUR FROM st."plannedBoardAt" AT TIME ZONE '${TZ}')::int AS hour, COUNT(*) AS count ${base} GROUP BY 1 ORDER BY 1`, { from, to })
    ]);
    const map = (rows) => rows.map((x) => ({ stationId: Number(x.stationId), name: x.name, count: num(x.count) }));
    return {
        range: { from, to },
        topBoarding: map(boarding),
        topAlighting: map(alighting),
        boardingByHour: Array.from({ length: 24 }, (_, h) => ({ hour: h, count: num(hours.find((x) => Number(x.hour) === h)?.count) }))
    };
};

export const scansReport = async (query = {}) => {
    const { from, to } = parseRange(query);
    const rows = await select(
        `SELECT kind, result, reason, COUNT(*) AS count FROM (
             SELECT 'ticket' AS kind, result, reason FROM ticket_qr_scan_logs WHERE "createdAt" BETWEEN :from AND :to
             UNION ALL
             SELECT 'journey_pass' AS kind, result, reason FROM journey_pass_scans WHERE "createdAt" BETWEEN :from AND :to
         ) x GROUP BY kind, result, reason ORDER BY count DESC`,
        { from, to }
    );
    return { range: { from, to }, breakdown: rows.map((x) => ({ kind: x.kind, result: x.result, reason: x.reason, count: num(x.count) })) };
};
