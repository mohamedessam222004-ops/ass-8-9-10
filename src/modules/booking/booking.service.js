import crypto from "node:crypto";
import { assertProfileComplete } from "../user/profile.service.js";
import { awardLoyaltyInTransaction, revokeLoyaltyInTransaction } from "../payment/loyalty.core.js";
import { cancelPassInTransaction, issueJourneyPassInTransaction } from "../journey/pass.service.js";

import { Op } from "sequelize";

import { sequelize } from "../../db/connection.db.js";

import {

    bookingmodel,

    bookingsegmentmodel,

    bookingstatushistorymodel,

    passengermodel,

    paymentmodel,

    routemodel,

    stationmodel,

    ticketmodel,

    tripmodel,

    vehiclemodel

} from "../../db/model/index.js";

import {

    BookingStatusEnum,

    RoleEnum,

    SegmentStatusEnum,

    TicketStatusEnum,

    TransportTypeEnum,

    TripStatusEnum,

    VehicleStatusEnum

} from "../../common/enum/index.js";

import { BadRequestExeption, conflictExeption, NotfoundExeption } from "../../common/exceptions/error.exceptions.js";

import { isUuid, parsePagination } from "../../common/utils/validators.js";

import { BOOKING_HOLD_MINUTES } from "../config.js";

import { ensurePassenger } from "../user/passenger.service.js";

import { refundApprovedPayment } from "../payment/payment.refund.js";




const isStationId = (value) => typeof value === "string" && /^\d{1,18}$/.test(value);



const MAX_SEGMENTS = 4;

const LOYALTY_EGP_PER_POINT = 10;






const loyaltyPointsFor = (totalCost) => Math.floor(totalCost / LOYALTY_EGP_PER_POINT);


const ROUTE_ATTRIBUTES = ["id", "nameEn", "nameAr", "transportType", "fareType", "baseFare", "farePerKm"];

const tripInclude = [
    { model: routemodel, as: "route", attributes: ROUTE_ATTRIBUTES },
    { model: vehiclemodel, as: "vehicle" }
];



const bookingInclude = [

    {

        model: bookingsegmentmodel,

        as: "segments",

        separate: true,

        order: [["position", "ASC"]],

        include: [

            { model: tripmodel, as: "trip", include: tripInclude },

            { model: ticketmodel, as: "ticket" }

        ]

    },

    {

        model: bookingstatushistorymodel,

        as: "history",

        separate: true,

        order: [["id", "ASC"]]

    },

    {

        model: paymentmodel,

        as: "payment",

        attributes: ["id", "status", "amount", "source", "methodLabel", "paidAt", "refundedAt"]

    }

];



const loadBooking = (id, options = {}) =>

    bookingmodel.findByPk(id, { include: bookingInclude, ...options });



const addHistory = ({ bookingId, from = null, to, changedBy = null, note = null, transaction }) =>

    bookingstatushistorymodel.create(

        { bookingId, fromStatus: from, toStatus: to, changedBy, note },

        { transaction }

    );



const isAdmin = (user) => user.role >= RoleEnum.ADMIN;



const generateTicketNumber = () => `TKT-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;



const adjustLoyaltyPoints = async (passengerId, delta, transaction) => {

    const passenger = await passengermodel.findByPk(passengerId, {

        transaction,

        lock: transaction.LOCK.UPDATE

    });

    if (!passenger) return;



    passenger.loyaltyPoints = Math.max(passenger.loyaltyPoints + delta, 0);

    await passenger.save({ transaction });

};





const assertCanAccess = async (user, booking) => {

    if (!booking) throw NotfoundExeption("Booking not found");

    if (isAdmin(user)) return;



    const passenger = await passengermodel.findOne({ where: { userId: user.id } });

    if (!passenger || passenger.id !== booking.passengerId) {

        throw NotfoundExeption("Booking not found");

    }

};




const cairoOffsetMinutes = (instant) => {

    const label =

        new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Cairo", timeZoneName: "longOffset" })

            .formatToParts(instant)

            .find((part) => part.type === "timeZoneName")?.value ?? "GMT";

    const match = label.match(/^GMT([+-])(\d{1,2})(?::(\d{2}))?$/);

    if (!match) return 0;

    return (match[1] === "-" ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3] ?? 0));

};



export const cairoDayRange = (date) => {

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) return null;



    const midnightUtc = new Date(`${date}T00:00:00Z`);

    if (Number.isNaN(midnightUtc.getTime()) || midnightUtc.toISOString().slice(0, 10) !== date) return null;



    const offset = cairoOffsetMinutes(new Date(`${date}T12:00:00Z`));

    const start = new Date(midnightUtc.getTime() - offset * 60000);

    return { start, end: new Date(start.getTime() + 24 * 3600 * 1000) };

};




const isTripId = (value) => {
    const id = Number(value);

    return (
        value !== null &&
        value !== undefined &&
        value !== "" &&
        Number.isSafeInteger(id) &&
        id > 0
    );
};

const parseSegments = (segments) => {
    if (!Array.isArray(segments) || segments.length === 0) {
        throw BadRequestExeption("segments must be a non-empty array");
    }

    if (segments.length > MAX_SEGMENTS) {
        throw BadRequestExeption(
            `A booking can contain at most ${MAX_SEGMENTS} segments`
        );
    }

    const seen = new Set();

    return segments.map((segment) => {
        if (!isTripId(segment?.tripId)) {
            throw BadRequestExeption(
                "Each segment needs a valid numeric tripId"
            );
        }

        const tripId = Number(segment.tripId);

        if (seen.has(tripId)) {
            throw BadRequestExeption(
                "The same trip cannot appear twice in one booking"
            );
        }

        seen.add(tripId);

        let seatNumber;

        if (segment.seatNumber !== undefined && segment.seatNumber !== null) {
            if (
                !Number.isInteger(segment.seatNumber) ||
                segment.seatNumber < 1
            ) {
                throw BadRequestExeption(
                    "seatNumber must be a positive integer"
                );
            }

            seatNumber = segment.seatNumber;
        }

        return { tripId, seatNumber };
    });
};








const EXPIRY_THROTTLE_MS = 15_000;
let lastExpiryRun = 0;
let runningExpiry = null;

export const expireStaleBookings = async ({ force = false } = {}) => {
    if (!force && Date.now() - lastExpiryRun < EXPIRY_THROTTLE_MS) return;
    if (runningExpiry) return runningExpiry;
    lastExpiryRun = Date.now();
    runningExpiry = runExpireStaleBookings().finally(() => { runningExpiry = null; });
    return runningExpiry;
};

export const startBookingExpiryJob = (intervalMs = 60_000) => {
    const timer = setInterval(() => {
        expireStaleBookings({ force: true }).catch((error) => console.error("[booking] expiry job failed:", error.message));
    }, intervalMs);
    timer.unref();
    return () => clearInterval(timer);
};

const runExpireStaleBookings = async () => {

    await sequelize.transaction(async (transaction) => {

        const stale = await bookingmodel.findAll({

            where: { status: BookingStatusEnum.PENDING, expiresAt: { [Op.lt]: new Date() } },

            attributes: ["id"],

            transaction,

            lock: transaction.LOCK.UPDATE,

            skipLocked: true

        });

        if (!stale.length) return;



        const ids = stale.map((booking) => booking.id);



        await bookingmodel.update(

            { status: BookingStatusEnum.EXPIRED },

            { where: { id: ids }, transaction }

        );

        await bookingsegmentmodel.update(

            { status: SegmentStatusEnum.CANCELLED },

            { where: { bookingId: ids, status: SegmentStatusEnum.ACTIVE }, transaction }

        );

        await bookingstatushistorymodel.bulkCreate(

            ids.map((bookingId) => ({

                bookingId,

                fromStatus: BookingStatusEnum.PENDING,

                toStatus: BookingStatusEnum.EXPIRED,

                note: "Payment hold expired"

            })),

            { transaction }

        );

    });

};







export const listStations = async ({
    q,
    mode,
    line,
    limit = 200
} = {}) => {
    const where = {};

    const escapeLike = (value) =>
        value.replace(/[\\%_]/g, "\\$&");

    if (typeof mode === "string" && mode.trim()) {
        where.mode = mode.trim();
    }

    if (typeof line === "string" && line.trim()) {
        where.line = {
            [Op.iLike]: `%${escapeLike(line.trim())}%`
        };
    }

    if (typeof q === "string" && q.trim()) {
        const term = `%${escapeLike(q.trim())}%`;

        where[Op.or] = [
            { name: { [Op.iLike]: term } },
            { nameAr: { [Op.iLike]: term } }
        ];
    }

    const safeLimit = Math.min(
        Math.max(Number.parseInt(limit, 10) || 200, 1),
        500
    );

    return await stationmodel.findAll({
        where,
        order: [
            ["mode", "ASC"],
            ["line", "ASC"],
            ["sequence", "ASC"]
        ],
        limit: safeLimit
    });
};



export const transportCoverage = async () => {

    const [routeRows] = await sequelize.query(`
        SELECT
            r.transport_type AS type,
            COUNT(DISTINCT r.id)::int AS routes,

            (
                SELECT jsonb_build_object(
                    'id', r2.id,
                    'nameEn', r2.name_en,
                    'nameAr', r2.name_ar
                )
                FROM public.routes AS r2
                WHERE r2.transport_type = r.transport_type
                ORDER BY r2.id ASC
                LIMIT 1
            ) AS "sampleRoute"

        FROM public.routes AS r

        GROUP BY r.transport_type

        ORDER BY r.transport_type ASC;
    `);

    const [vehicleRows] = await sequelize.query(`
        SELECT transport_type AS type, COUNT(*)::int AS vehicles
        FROM public.vehicles
        WHERE status = :active
        GROUP BY transport_type
    `, { replacements: { active: VehicleStatusEnum.ACTIVE } });

    const [tripRows] = await sequelize.query(`
        SELECT r.transport_type AS type, COUNT(*)::int AS "upcomingTrips"
        FROM public.trips t
        INNER JOIN public.routes r ON r.id = t.route_id
        WHERE t.start_time > (:now)::timestamp
        GROUP BY r.transport_type
    `, { replacements: { now: new Date() } });

    const vehiclesByType = new Map(vehicleRows.map((row) => [row.type, Number(row.vehicles) || 0]));
    const tripsByType = new Map(tripRows.map((row) => [row.type, Number(row.upcomingTrips) || 0]));

    const types = routeRows.map((row) => ({
        type: row.type,
        routes: Number(row.routes) || 0,
        vehicles: vehiclesByType.get(row.type) ?? 0,
        upcomingTrips: tripsByType.get(row.type) ?? 0,
        sampleRoute: row.sampleRoute ?? null
    }));

    return {
        types,
        missing: types
            .filter((item) => item.upcomingTrips === 0)
            .map((item) => item.type)
    };
};


export const searchTrips = async (query = {}) => {
    const { from, to, type } = query;

    if (!isStationId(from) || !isStationId(to)) {
        throw BadRequestExeption(
            "from and to must be valid station ids"
        );
    }

    const fromId = Number(from);
    const toId = Number(to);

    if (fromId === toId) {
        throw BadRequestExeption(
            "from and to must be different stations"
        );
    }

    const { page, limit, offset } = parsePagination(query);

    const replacements = {
        activeVehicle: VehicleStatusEnum.ACTIVE,
        now: new Date(),
        fromId,
        toId,
        limit,
        offset
    };

    let typeCondition = "";

    if (type !== undefined && type !== "") {
        if (typeof type !== "string" || !/^[a-z_]{1,20}$/.test(type)) {
            throw BadRequestExeption("type must be a transport type like metro, lrt, monorail");
        }
        typeCondition = `
            AND r.transport_type = :transportType
        `;

        replacements.transportType = type;
    }

    const [rows] = await sequelize.query(`
        SELECT
            t.id AS "tripId",
            t.route_id AS "routeId",
            t.vehicle_id AS "vehicleId",
            t.start_time AS "startTime",
            t.end_time AS "endTime",

            r.id AS "route.id",
            r.name_en AS "route.nameEn",
            r.name_ar AS "route.nameAr",
            r.transport_type AS "route.transportType",

            s_from.catalog_id AS "from.id",
            rs_from.stop_sequence AS "from.sequence",
            s_from.name_en AS "from.name",
            s_from.name_ar AS "from.nameAr",

            s_to.catalog_id AS "to.id",
            rs_to.stop_sequence AS "to.sequence",
            s_to.name_en AS "to.name",
            s_to.name_ar AS "to.nameAr",

            COUNT(*) OVER() AS total

        FROM public.trips t

        INNER JOIN public.routes r
            ON r.id = t.route_id

        -- بس الرحلات اللي ينفع تتحجز: مركبتها شغالة (نفس شرط createBooking)
        INNER JOIN public.vehicles v
            ON v.id = t.vehicle_id
            AND v.status = :activeVehicle

        INNER JOIN public.transit_station_catalog s_from
            ON s_from.catalog_id = :fromId

        INNER JOIN public.transit_station_catalog s_to
            ON s_to.catalog_id = :toId

        INNER JOIN public.route_stations rs_from
            ON rs_from.route_id = r.id
            AND rs_from.stop_sequence = s_from.seq

        INNER JOIN public.route_stations rs_to
            ON rs_to.route_id = r.id
            AND rs_to.stop_sequence = s_to.seq
            AND rs_from.stop_sequence < rs_to.stop_sequence

        WHERE t.start_time > (:now)::timestamp
          AND r.name_en = s_from.mode || ' - ' || s_from.line
                || CASE WHEN s_from.branch <> '' THEN ' - ' || s_from.branch ELSE '' END
          AND r.name_en = s_to.mode || ' - ' || s_to.line
                || CASE WHEN s_to.branch <> '' THEN ' - ' || s_to.branch ELSE '' END
        ${typeCondition}

        ORDER BY r.id ASC, t.start_time ASC

        LIMIT :limit
        OFFSET :offset;
    `, {
        replacements
    });

    const total = rows.length
        ? Number(rows[0].total)
        : 0;

    return {
        total,
        page,
        limit,
        trips: rows.map(({ total, ...trip }) => trip)
    };
};







export const createBooking = async (user, body = {}, { fares } = {}) => {
    await assertProfileComplete(user);

    const items = parseSegments(body?.segments);

    if (fares !== undefined) {
        if (!Array.isArray(fares) || fares.length !== items.length || fares.some((fare) => !Number.isFinite(fare) || fare < 0)) {
            throw new Error("createBooking: fares must be a non-negative number per segment");
        }
    }

    const tripIds = items.map((item) => item.tripId);



    await expireStaleBookings({ force: true });

    const passenger = await ensurePassenger(user.id);



    let bookingId;

    try {

        bookingId = await sequelize.transaction(async (transaction) => {


            const trips = await tripmodel.findAll({

                where: { id: [...tripIds].sort((a, b) => a - b) },

                order: [["id", "ASC"]],

                transaction,

                lock: transaction.LOCK.UPDATE

            });

            if (trips.length !== tripIds.length) throw NotfoundExeption("One or more trips were not found");



            const tripById = new Map(trips.map((trip) => [trip.id, trip]));

            const vehicles = await vehiclemodel.findAll({

                where: { id: trips.map((trip) => trip.vehicleId) },

                transaction

            });

            const vehicleById = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));


const now = new Date();

let previousDeparture = null;

for (const item of items) {

    const trip = tripById.get(item.tripId);

    const vehicle = vehicleById.get(trip.vehicleId);

    if (
        trip.startTime <= now ||
        vehicle?.status !== VehicleStatusEnum.ACTIVE
    ) {
        throw conflictExeption("Trip is not available for booking");
    }

    if (previousDeparture && trip.startTime <= previousDeparture) {
        throw BadRequestExeption("Segments must be in chronological order");
    }

    previousDeparture = trip.startTime;
}



            const duplicate = await bookingsegmentmodel.findOne({

                where: { tripId: tripIds, status: SegmentStatusEnum.ACTIVE },

                include: [{ model: bookingmodel, as: "booking", required: true, where: { passengerId: passenger.id } }],

                transaction

            });

            if (duplicate) throw conflictExeption("You already have a booking on one of these trips");



            const activeSeats = await bookingsegmentmodel.findAll({

                where: { tripId: tripIds, status: SegmentStatusEnum.ACTIVE },

                attributes: ["tripId", "seatNumber"],

                transaction,

                raw: true

            });

            const takenByTrip = new Map();

            for (const { tripId, seatNumber } of activeSeats) {

                if (!takenByTrip.has(tripId)) takenByTrip.set(tripId, new Set());

                takenByTrip.get(tripId).add(seatNumber);

            }


const FARE_BY_TYPE = { metro: 8, monorail: 22, lrt: 15, brt: 15, train: 30, hsr: 100 };

const routeIds = [...new Set(items.map((item) => tripById.get(item.tripId).routeId))];
const routeRows = await routemodel.findAll({
    where: { id: routeIds },
    attributes: ROUTE_ATTRIBUTES,
    transaction,
    raw: true
});
const routeById = new Map(routeRows.map((r) => [r.id, r]));

const fareOf = (routeId) => {
    const route = routeById.get(routeId);
    const base = Number(route?.baseFare);
    if (base > 0) return base;
    return FARE_BY_TYPE[route?.transportType] ?? 10;
};
            const segmentRows = [];

            let total = 0;

            items.forEach((item, index) => {

                const trip = tripById.get(item.tripId);

                const capacity = vehicleById.get(trip.vehicleId)?.capacity ?? 0;

                const taken = takenByTrip.get(trip.id) ?? new Set();



                let seat = item.seatNumber;

                if (seat !== undefined) {

                    if (seat > capacity) throw BadRequestExeption(`Seat number must be between 1 and ${capacity}`);

                    if (taken.has(seat)) throw conflictExeption(`Seat ${seat} is already taken`);

                } else {

                    seat = 1;

                    while (seat <= capacity && taken.has(seat)) seat++;

                    if (seat > capacity) throw conflictExeption("Trip is full");

                }



                const price = fares ? Math.round(fares[index] * 100) / 100 : fareOf(trip.routeId);

                segmentRows.push({

                    tripId: trip.id,

                    routeId: trip.routeId,

                    seatNumber: seat,

                    price,

                    position: index + 1

                });

                total += price;

            });



            const booking = await bookingmodel.create(

                {

                    passengerId: passenger.id,

                    status: BookingStatusEnum.PENDING,

                    totalCost: Math.round(total * 100) / 100,

                    expiresAt: new Date(Date.now() + BOOKING_HOLD_MINUTES * 60000)

                },

                { transaction }

            );



            await bookingsegmentmodel.bulkCreate(

                segmentRows.map((row) => ({ ...row, bookingId: booking.id })),

                { transaction, validate: true }

            );



            await addHistory({

                bookingId: booking.id,

                to: BookingStatusEnum.PENDING,

                changedBy: user.id,

                note: "Booking created",

                transaction

            });



            return booking.id;

        });

    } catch (error) {


        if (error.name === "SequelizeUniqueConstraintError") {

            throw conflictExeption("A seat was just taken, please try again");

        }

        throw error;

    }



    return await loadBooking(bookingId);

};






export const listBookings = async (user, query = {}) => {

    const { status } = query;

    if (status && !Object.values(BookingStatusEnum).includes(status)) {

        throw BadRequestExeption("invalid booking status");

    }



    await expireStaleBookings();

    const { page, limit, offset } = parsePagination(query);



    const passenger = await passengermodel.findOne({ where: { userId: user.id } });

    if (!passenger) return { total: 0, page, limit, bookings: [] };



    const { rows, count } = await bookingmodel.findAndCountAll({

        where: { passengerId: passenger.id, ...(status && { status }) },

        include: bookingInclude,

        order: [["createdAt", "DESC"]],

        limit,

        offset,

        distinct: true

    });



    return { total: count, page, limit, bookings: rows };

};



export const getBooking = async (user, bookingId) => {

    if (!isUuid(bookingId)) throw BadRequestExeption("invalid booking id");



    await expireStaleBookings();

    const booking = await loadBooking(bookingId);

    await assertCanAccess(user, booking);



    return booking;

};








export const confirmBookingInTransaction = async ({

    bookingId,

    changedBy = null,

    note = "Payment received",

    transaction

}) => {

    const booking = await bookingmodel.findByPk(bookingId, { transaction, lock: transaction.LOCK.UPDATE });

    if (!booking) throw NotfoundExeption("Booking not found");



    if (booking.status !== BookingStatusEnum.PENDING) {

        throw conflictExeption(`A ${booking.status} booking cannot be confirmed`);

    }

    if (booking.expiresAt && booking.expiresAt <= new Date()) {

        throw conflictExeption("Booking hold has expired, please book again");

    }



    const segments = await bookingsegmentmodel.findAll({

        where: { bookingId, status: SegmentStatusEnum.ACTIVE },

        order: [["position", "ASC"]],

        transaction

    });

    if (!segments.length) throw conflictExeption("Booking has no active segments");



      await ticketmodel.bulkCreate(
        segments.map((segment) => ({
            bookingSegmentId: segment.id,
            ticketNumber: generateTicketNumber(),
            status: TicketStatusEnum.ISSUED,
            issuedAt: new Date()
        })),
        { transaction }
    );

    await issueJourneyPassInTransaction({ bookingId, segments, transaction });

    booking.status = BookingStatusEnum.CONFIRMED;

    booking.expiresAt = null;

    await booking.save({ transaction });



    await awardLoyaltyInTransaction({ passengerId: booking.passengerId, tickets: segments.length, bookingId: booking.id, transaction });

    await addHistory({

        bookingId,

        from: BookingStatusEnum.PENDING,

        to: BookingStatusEnum.CONFIRMED,

        changedBy,

        note,

        transaction

    });



    return booking;

};



export const confirmBooking = async ({ bookingId, changedBy = null, note = "Payment received" } = {}) => {

    if (!isUuid(bookingId)) throw BadRequestExeption("invalid booking id");



    await sequelize.transaction((transaction) =>

        confirmBookingInTransaction({ bookingId, changedBy, note, transaction })

    );

    return await loadBooking(bookingId);

};








export const cancelBooking = async (user, bookingId) => {

    if (!isUuid(bookingId)) throw BadRequestExeption("invalid booking id");

    // كله في transaction واحدة: الحجز يتلغي + الـ QR يبطل + الفلوس ترجع المحفظة في نفس اللحظة (أو مفيش حاجة تحصل خالص)
    const refund = await sequelize.transaction(async (transaction) => {

        const booking = await bookingmodel.findByPk(bookingId, { transaction, lock: transaction.LOCK.UPDATE });

        await assertCanAccess(user, booking);

        if (![BookingStatusEnum.PENDING, BookingStatusEnum.CONFIRMED].includes(booking.status)) {
            throw conflictExeption(`A ${booking.status} booking cannot be cancelled`);
        }

        const segments = await bookingsegmentmodel.findAll({
            where: { bookingId, status: SegmentStatusEnum.ACTIVE },
            include: [{ model: tripmodel, as: "trip", attributes: ["id", "startTime"] }],
            transaction
        });

        const previousStatus = booking.status;
        // مفيش حد وقت للإلغاء: الراكب يقدر يلغي في أي وقت، طالما ما دخلش من البوابة.
        // لو دخل (أو خلّص) مينفعش يلغي، وإلا يركب ويرجّع فلوسه.
        if (previousStatus === BookingStatusEnum.CONFIRMED) {
            const [started] = await sequelize.query(
                `SELECT 1 FROM journey_passes WHERE "bookingId" = :bookingId AND ("enteredAt" IS NOT NULL OR status = 'completed')
                 UNION ALL
                 SELECT 1 FROM tickets t JOIN booking_segments s ON s.id = t."bookingSegmentId"
                  WHERE s."bookingId" = :bookingId AND t.status IN (:used) LIMIT 1`,
                { replacements: { bookingId, used: [TicketStatusEnum.ENTERED, TicketStatusEnum.USED] }, type: sequelize.QueryTypes.SELECT, transaction }
            );
            if (started) throw conflictExeption("You already entered the gate with this ticket, so it cannot be cancelled", { reason: "already_entered" });
        }

        await bookingsegmentmodel.update(
            { status: SegmentStatusEnum.CANCELLED },
            { where: { bookingId, status: SegmentStatusEnum.ACTIVE }, transaction }
        );

        if (segments.length) {
            await ticketmodel.update(
                { status: TicketStatusEnum.CANCELLED },
                {
                    where: {
                        bookingSegmentId: segments.map((segment) => segment.id),
                        status: TicketStatusEnum.ISSUED
                    },
                    transaction
                }
            );
        }

        if (previousStatus === BookingStatusEnum.CONFIRMED) {
            await revokeLoyaltyInTransaction({ passengerId: booking.passengerId, tickets: segments.length, transaction });
        }

        booking.status = BookingStatusEnum.CANCELLED;
        booking.expiresAt = null;
        await booking.save({ transaction });

        // الـ QR بيبطل فوراً (البوابات بترفضه من اللحظة دي)
        const passesCancelled = await cancelPassInTransaction({ bookingId, transaction });

        const refunded = await refundApprovedPayment({ bookingId, transaction });

        await addHistory({
            bookingId,
            from: previousStatus,
            to: BookingStatusEnum.CANCELLED,
            changedBy: user.id,
            note:
                "Cancelled by " + (isAdmin(user) ? "admin" : "passenger") +
                (refunded ? ` - ${refunded.amount} ${refunded.currency} refunded to wallet` : ""),
            transaction
        });

        return {
            refunded: Boolean(refunded),
            amount: refunded ? Number(refunded.amount) : 0,
            currency: refunded?.currency ?? null,
            to: refunded ? "wallet" : null,
            walletBalance: refunded?.walletBalance ?? null,
            refundedAt: refunded?.refundedAt ?? null,
            qrRevoked: passesCancelled > 0
        };
    });

    const booking = await loadBooking(bookingId);
    // نفس شكل الرد القديم (الحجز) + تفاصيل الاسترداد
    return Object.assign(booking.toJSON ? booking.toJSON() : booking, { refund });
};
