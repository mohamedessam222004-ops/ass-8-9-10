// Notifications (the bell on the website / app): a new sign-in, and every booking status change
// (pending → confirmed / cancelled / expired / completed).
// Booking notifications come from one place: every status change writes a booking_status_history row,
// and the hooks below turn each row into a notification for the passenger's account.
// A notification is written only after the booking's transaction commits, and a failure here never
// breaks the booking itself (it is logged and skipped).
import { sequelize } from "../../db/connection.db.js";
import { bookingstatushistorymodel, notificationmodel } from "../../db/model/index.js";
import { BookingStatusEnum } from "../../common/enum/booking.enum.js";
import { NotfoundExeption } from "../../common/exceptions/error.exceptions.js";
import { isUuid } from "../../common/utils/validators.js";

export const NotificationTypeEnum = {
    LOGIN: "login",
    WELCOME: "welcome",
    BOOKING_PENDING: "booking_pending",
    BOOKING_CONFIRMED: "booking_confirmed",
    BOOKING_CANCELLED: "booking_cancelled",
    BOOKING_EXPIRED: "booking_expired",
    BOOKING_COMPLETED: "booking_completed",
};

const KEEP_PER_USER = 100;

const money = (n) => `EGP ${Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

// "Chrome on Windows" from a user agent (or the app's deviceInfo text)
export const describeDevice = (ua = "") => {
    if (typeof ua !== "string" || !ua) return null;
    if (/ARRIVE|Capacitor|; wv\)/i.test(ua)) return "the ARRIVE app";
    const browser = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox"
        : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : null;
    const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad|iOS/.test(ua) ? "iOS"
        : /Mac OS X|Macintosh/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : null;
    if (browser && os) return `${browser} on ${os}`;
    return browser || os || ua.slice(0, 60);
};

const BOOKING_TEXT = {
    [BookingStatusEnum.PENDING]: [NotificationTypeEnum.BOOKING_PENDING, "Booking pending payment",
        (d) => `Your booking (${money(d.amount)}) is waiting for payment. Pay within a few minutes to keep your seats.`],
    [BookingStatusEnum.CONFIRMED]: [NotificationTypeEnum.BOOKING_CONFIRMED, "Booking confirmed",
        (d) => `Payment received (${money(d.amount)}). Your QR ticket is ready in My Tickets.`],
    [BookingStatusEnum.CANCELLED]: [NotificationTypeEnum.BOOKING_CANCELLED, "Booking cancelled",
        (d) => d.refunded ? `Your booking was cancelled and ${money(d.amount)} was refunded to your wallet.` : "Your booking was cancelled."],
    [BookingStatusEnum.EXPIRED]: [NotificationTypeEnum.BOOKING_EXPIRED, "Booking expired",
        () => "The payment time ran out, so the booking was released. You can book the trip again."],
    [BookingStatusEnum.COMPLETED]: [NotificationTypeEnum.BOOKING_COMPLETED, "Journey completed",
        () => "Thanks for riding with ARRIVE! You can rate this trip from My Tickets."],
};

// write now, or right after the surrounding transaction commits; never throws
const writeLater = (transaction, rows) => {
    const write = () => notificationmodel.bulkCreate(rows).catch((error) => console.error("notification failed:", error.message));
    if (transaction) transaction.afterCommit(write);
    else write();
};

export const notify = ({ userId, type, title, body = null, data = null, transaction = null }) => {
    if (!userId) return;
    writeLater(transaction, [{ userId, type, title, body, data }]);
};

export const notifyLogin = ({ user, deviceInfo, isNew = false }) => {
    const device = describeDevice(deviceInfo);
    if (isNew) {
        return notify({ userId: user.id, type: NotificationTypeEnum.WELCOME, title: "Welcome to ARRIVE",
            body: "Your account is ready. Plan a trip, top up your wallet, or ask the assistant.", data: { device } });
    }
    notify({ userId: user.id, type: NotificationTypeEnum.LOGIN, title: "New sign-in to your account",
        body: `${device ? `Signed in from ${device}. ` : ""}If this wasn't you, change your password.`, data: { device } });
};

// booking history rows -> notifications for the passengers' accounts
const onHistory = async (rows, options = {}) => {
    try {
        const wanted = rows.filter((r) => BOOKING_TEXT[r.toStatus]);
        if (!wanted.length) return;
        const owners = await sequelize.query(
            `SELECT b.id, b."totalCost" AS amount, p."userId" FROM bookings b JOIN passengers p ON p.id = b."passengerId" WHERE b.id IN (:ids)`,
            { replacements: { ids: [...new Set(wanted.map((r) => r.bookingId))] }, type: sequelize.QueryTypes.SELECT, transaction: options.transaction }
        );
        const byId = new Map(owners.map((o) => [o.id, o]));
        const out = [];
        for (const r of wanted) {
            const owner = byId.get(r.bookingId);
            if (!owner?.userId) continue;
            const [type, title, text] = BOOKING_TEXT[r.toStatus];
            const data = {
                bookingId: r.bookingId,
                status: r.toStatus,
                from: r.fromStatus ?? null,
                amount: Number(owner.amount),
                refunded: r.toStatus === BookingStatusEnum.CANCELLED && r.fromStatus === BookingStatusEnum.CONFIRMED,
            };
            out.push({ userId: owner.userId, type, title, body: text(data), data });
        }
        if (out.length) writeLater(options.transaction, out);
    } catch (error) {
        console.error("booking notification failed:", error.message);
    }
};

bookingstatushistorymodel.addHook("afterCreate", "notify", (row, options) => onHistory([row], options));
bookingstatushistorymodel.addHook("afterBulkCreate", "notify", (rows, options) => onHistory(rows, options));

// ---------------------------------------------------------------- API
const view = (n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, data: n.data, read: !!n.readAt, createdAt: n.createdAt });

export const listNotifications = async (user, { limit } = {}) => {
    const take = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 50);
    const [rows, unread] = await Promise.all([
        notificationmodel.findAll({ where: { userId: user.id }, order: [["createdAt", "DESC"]], limit: take }),
        notificationmodel.count({ where: { userId: user.id, readAt: null } }),
    ]);
    return { items: rows.map(view), unread };
};

export const unreadCount = async (user) => ({ unread: await notificationmodel.count({ where: { userId: user.id, readAt: null } }) });

export const markRead = async (user, id) => {
    if (!isUuid(id)) throw NotfoundExeption("Notification not found");
    const [n] = await notificationmodel.update({ readAt: new Date() }, { where: { id, userId: user.id, readAt: null } });
    if (!n && !(await notificationmodel.count({ where: { id, userId: user.id } }))) throw NotfoundExeption("Notification not found");
    return unreadCount(user);
};

export const markAllRead = async (user) => {
    await notificationmodel.update({ readAt: new Date() }, { where: { userId: user.id, readAt: null } });
    return { unread: 0 };
};

export const clearNotifications = async (user) => {
    await notificationmodel.destroy({ where: { userId: user.id } });
    return { unread: 0 };
};

// keep the newest KEEP_PER_USER per account (runs every few hours)
export const pruneNotifications = async () => {
    await sequelize.query(
        `DELETE FROM user_notifications n USING (
            SELECT id FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY "userId" ORDER BY "createdAt" DESC) AS rn FROM user_notifications) x WHERE x.rn > :keep
         ) old WHERE n.id = old.id`,
        { replacements: { keep: KEEP_PER_USER } }
    ).catch((error) => console.error("notification prune failed:", error.message));
};
export const startNotificationPruneJob = () => {
    const t = setInterval(pruneNotifications, 6 * 3600 * 1000);
    t.unref?.();
};
