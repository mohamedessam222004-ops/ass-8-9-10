import QRCode from "qrcode";
import { QueryTypes } from "sequelize";
import { sequelize } from "../../db/connection.db.js";
import {
    bookingmodel,
    bookingsegmentmodel,
    passengermodel,
    qrcodemodel,
    qrscanlogmodel,
    routemodel,
    ticketmodel,
    tripmodel
} from "../../db/model/index.js";
import { BookingStatusEnum, RoleEnum, SegmentStatusEnum, TicketStatusEnum, TripStatusEnum } from "../../common/enum/index.js";
import { PaymentStatusEnum } from "../../common/enum/payment.enum.js";
import {
    BadRequestExeption,
    conflictExeption,
    NotfoundExeption
} from "../../common/exceptions/error.exceptions.js";
import { isUuid, parsePagination } from "../../common/utils/validators.js";
import { TICKET_CHECKIN_EARLY_MINUTES, TICKET_CHECKIN_LATE_MINUTES, TICKET_MAX_RIDE_MINUTES } from "../config.js";
import { buildQrPayload, newNonce, parseQrPayload } from "./qr.crypto.js";

const isAdmin = (user) => user.role >= RoleEnum.ADMIN;

const ticketInclude = [
    {
        model: bookingsegmentmodel,
        as: "segment",
        required: true,
        include: [
            { model: bookingmodel, as: "booking", required: true },
            { model: tripmodel, as: "trip", required: true },
            { model: routemodel, as: "route" }
        ]
    },
    { model: qrcodemodel, as: "qr", required: false }
];

const findTicketFor = async (user, ticketId) => {
    if (!isUuid(ticketId)) throw BadRequestExeption("invalid ticket id");

    const ticket = await ticketmodel.findByPk(ticketId, { include: ticketInclude });
    if (!ticket) throw NotfoundExeption("Ticket not found");

    if (!isAdmin(user)) {
        const passenger = await passengermodel.findOne({ where: { userId: user.id } });
        if (!passenger || passenger.id !== ticket.segment.booking.passengerId) {
            throw NotfoundExeption("Ticket not found");
        }
    }
    return ticket;
};

const tripStart = (trip) => new Date(trip.startTime ?? trip.departureTime);

const windowFor = (trip) => {
    const start = tripStart(trip);
    return {
        validFrom: new Date(start.getTime() - TICKET_CHECKIN_EARLY_MINUTES * 60000),
        validUntil: new Date(start.getTime() + TICKET_CHECKIN_LATE_MINUTES * 60000)
    };
};

const describeTicket = (ticket) => {
    const { segment } = ticket;
    return {
        id: ticket.id,
        ticketNumber: ticket.ticketNumber,
        status: ticket.status,
        issuedAt: ticket.issuedAt,
        bookingId: segment.bookingId,
        seatNumber: segment.seatNumber,
        trip: { id: segment.trip.id, departureTime: tripStart(segment.trip), status: segment.trip.status ?? null },
        route: segment.route ? { id: segment.route.id, name: segment.route.nameEn ?? segment.route.name ?? null, nameAr: segment.route.nameAr ?? null } : null,
        enteredAt: ticket.qr?.enteredAt ?? null,
        exitedAt: ticket.qr?.usedAt ?? null,
        ...windowFor(segment.trip)
    };
};


export const listMyTickets = async (user, query = {}) => {
    const passenger = await passengermodel.findOne({ where: { userId: user.id } });
    const { page, limit, offset } = parsePagination(query, { defaultLimit: 20, maxLimit: 100 });
    if (!passenger) return { total: 0, page, limit, tickets: [] };

    const status = Object.values(TicketStatusEnum).includes(query.status) ? query.status : undefined;
    const { rows, count } = await ticketmodel.findAndCountAll({
        where: status ? { status } : {},
        include: [
            {
                ...ticketInclude[0],
                include: [
                    { model: bookingmodel, as: "booking", required: true, where: { passengerId: passenger.id } },
                    { model: tripmodel, as: "trip", required: true },
                    { model: routemodel, as: "route" }
                ]
            },
            { model: qrcodemodel, as: "qr", required: false }
        ],
        order: [["issuedAt", "DESC"]],
        limit,
        offset,
        distinct: true
    });

    return { total: count, page, limit, tickets: rows.map(describeTicket) };
};

export const getTicket = async (user, ticketId) => describeTicket(await findTicketFor(user, ticketId));


const hasPaidBooking = async (bookingId, transaction) => {
    const rows = await sequelize.query(
        `SELECT 1 FROM payments WHERE "bookingId" = :bookingId AND status = :status LIMIT 1`,
        {
            replacements: { bookingId, status: PaymentStatusEnum.APPROVED },
            type: QueryTypes.SELECT,
            transaction
        }
    );
    return rows.length > 0;
};

const getOrCreateQr = async (ticketId) => {
    let qr = await qrcodemodel.findOne({ where: { ticketId } });
    if (!qr) {
        await qrcodemodel.bulkCreate([{ ticketId, nonce: newNonce() }], { ignoreDuplicates: true });
        qr = await qrcodemodel.findOne({ where: { ticketId } });
    }
    return qr;
};

export const getTicketQr = async (user, ticketId, { format = "json" } = {}) => {
    if (!["json", "png"].includes(format)) throw BadRequestExeption("format must be json or png");

    const ticket = await findTicketFor(user, ticketId);
    if (![TicketStatusEnum.ISSUED, TicketStatusEnum.ENTERED].includes(ticket.status)) {
        throw conflictExeption(`A ${ticket.status} ticket has no active QR code`);
    }

    if (!(await hasPaidBooking(ticket.segment.bookingId))) {
        throw conflictExeption("QR is available only after the payment is confirmed");
    }

    const qr = await getOrCreateQr(ticket.id);
    const payload = buildQrPayload(ticket.id, qr.nonce);
    const options = { errorCorrectionLevel: "M", margin: 2, width: 320 };

    if (format === "png") return { png: await QRCode.toBuffer(payload, options) };

    return {
        ticket: describeTicket(ticket),
        payload,
        image: await QRCode.toDataURL(payload, options)
    };
};


const reject = (factory, reason, message, extra) => {
    try {
        factory(message, extra);
    } catch (error) {
        error.scanReason = reason;
        throw error;
    }
};

const writeLog = async ({ ticketId = null, scannedBy, result, reason }) => {
    try {
        await qrscanlogmodel.create({ ticketId, scannedBy, result, reason });
    } catch {
    }
};

export const scanTicket = async (admin, body = {}, { at } = {}) => {
    const { payload, tripId, gate } = body ?? {};
    const consume = body?.consume === undefined ? true : body.consume;

    if (!["entry", "exit"].includes(gate)) throw BadRequestExeption("gate must be entry or exit");
    if (typeof consume !== "boolean") throw BadRequestExeption("consume must be true or false");
    const scannedTripId = tripId === undefined || tripId === null || tripId === "" ? null : Number(tripId);
    if (scannedTripId !== null && (!Number.isSafeInteger(scannedTripId) || scannedTripId < 1)) {
        throw BadRequestExeption("tripId must be a positive integer");
    }

    const parsed = parseQrPayload(payload);
    if (!parsed) {
        await writeLog({ scannedBy: admin.id, result: "rejected", reason: "invalid_qr" });
        throw BadRequestExeption("Invalid QR code");
    }

    const ticketId = parsed.ticketId;
    let lateExit = null;
    try {
        const data = await sequelize.transaction(async (transaction) => {
            const ticket = await ticketmodel.findByPk(ticketId, { transaction, lock: transaction.LOCK.UPDATE });
            if (!ticket) reject(NotfoundExeption, "ticket_not_found", "Ticket not found");

            const qr = await qrcodemodel.findOne({ where: { ticketId }, transaction });
            if (!qr || qr.nonce !== parsed.nonce) reject(BadRequestExeption, "invalid_qr", "Invalid QR code");

            const segment = await bookingsegmentmodel.findByPk(ticket.bookingSegmentId, {
                transaction,
                include: [
                    { model: bookingmodel, as: "booking", required: true },
                    { model: tripmodel, as: "trip", required: true },
                    { model: routemodel, as: "route" }
                ]
            });

            if (ticket.status === TicketStatusEnum.USED) {
                reject(conflictExeption, "already_used", "Ticket was already used (entry and exit are done)", {
                    enteredAt: qr.enteredAt,
                    exitedAt: qr.usedAt
                });
            }
            if (ticket.status === TicketStatusEnum.CANCELLED) {
                reject(conflictExeption, "not_valid", "Ticket is cancelled or its booking is not confirmed");
            }
            if (ticket.status === TicketStatusEnum.EXPIRED) {
                reject(conflictExeption, "ride_too_long", "Ticket expired: exit was not scanned within the allowed ride time");
            }
            if (scannedTripId !== null && scannedTripId !== Number(segment.tripId)) {
                reject(conflictExeption, "wrong_trip", "This ticket is for a different trip");
            }

            const now = at ?? new Date();
            let rideMinutes = null;

            if (gate === "entry") {
                if (ticket.status === TicketStatusEnum.ENTERED) {
                    reject(conflictExeption, "already_entered", "Ticket already scanned at entry", { enteredAt: qr.enteredAt });
                }
                if (segment.status !== SegmentStatusEnum.ACTIVE || segment.booking.status !== BookingStatusEnum.CONFIRMED) {
                    reject(conflictExeption, "not_valid", "Ticket is cancelled or its booking is not confirmed");
                }
                if (!(await hasPaidBooking(segment.bookingId, transaction))) {
                    reject(conflictExeption, "not_paid", "Booking payment is not confirmed");
                }
                if (segment.trip.status === TripStatusEnum.CANCELLED) {
                    reject(conflictExeption, "trip_cancelled", "This trip was cancelled");
                }
                const { validFrom, validUntil } = windowFor(segment.trip);
                if (now < validFrom) {
                    reject(conflictExeption, "too_early", "Too early: boarding has not opened for this ticket", { validFrom });
                }
                if (now > validUntil) {
                    reject(conflictExeption, "expired", "Ticket validity window has ended", { validUntil });
                }

                if (consume) {
                    ticket.status = TicketStatusEnum.ENTERED;
                    await ticket.save({ transaction });
                    qr.enteredAt = now;
                    qr.enteredBy = admin.id;
                }
            } else {
                if (ticket.status !== TicketStatusEnum.ENTERED) {
                    reject(conflictExeption, "not_entered", "Ticket was not scanned at entry");
                }
                rideMinutes = Math.round((now - qr.enteredAt) / 60000);
                if (rideMinutes > TICKET_MAX_RIDE_MINUTES) {
                    if (consume) {
                        ticket.status = TicketStatusEnum.EXPIRED;
                        await ticket.save({ transaction });
                        lateExit = { rideMinutes };
                        return null;
                    }
                    reject(conflictExeption, "ride_too_long", "Ride time exceeded the allowed maximum", { rideMinutes });
                }

                if (consume) {
                    ticket.status = TicketStatusEnum.USED;
                    await ticket.save({ transaction });
                    qr.usedAt = now;
                    qr.usedBy = admin.id;
                }
            }

            qr.scanCount += 1;
            await qr.save({ transaction });

            return {
                valid: true,
                gate,
                consumed: consume,
                rideMinutes,
                ticket: describeTicket({
                    id: ticket.id,
                    ticketNumber: ticket.ticketNumber,
                    status: ticket.status,
                    issuedAt: ticket.issuedAt,
                    segment,
                    qr
                })
            };
        });

        if (lateExit) {
            const error = new Error("Ride time exceeded the allowed maximum: ticket expired", {
                cause: { status: 409, rideMinutes: lateExit.rideMinutes }
            });
            error.scanReason = "ride_too_long";
            throw error;
        }

        await writeLog({
            ticketId,
            scannedBy: admin.id,
            result: "accepted",
            reason: !consume ? "verified" : gate === "entry" ? "entered" : "exited"
        });
        return data;
    } catch (error) {
        if (error.scanReason) {
            await writeLog({
                ticketId: error.scanReason === "invalid_qr" ? null : ticketId,
                scannedBy: admin.id,
                result: "rejected",
                reason: error.scanReason
            });
        }
        throw error;
    }
};

export const listScanLogs = async (query = {}) => {
    const { page, limit, offset } = parsePagination(query, { defaultLimit: 20, maxLimit: 100 });
    const where = {};
    if (isUuid(query.ticketId)) where.ticketId = query.ticketId;
    if (["accepted", "rejected"].includes(query.result)) where.result = query.result;

    const { rows, count } = await qrscanlogmodel.findAndCountAll({
        where,
        order: [["createdAt", "DESC"]],
        limit,
        offset
    });
    return { total: count, page, limit, logs: rows };
};
