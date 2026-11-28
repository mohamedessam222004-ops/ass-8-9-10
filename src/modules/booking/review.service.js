import { Op } from "sequelize";
import { sequelize } from "../../db/connection.db.js";
import { bookingmodel, passengermodel, tripreviewmodel, usermodel } from "../../db/model/index.js";
import { BookingStatusEnum } from "../../common/enum/index.js";
import { BadRequestExeption, conflictExeption, NotfoundExeption } from "../../common/exceptions/error.exceptions.js";
import { isUuid } from "../../common/utils/validators.js";

const ownBooking = async (user, bookingId) => {
    if (!isUuid(bookingId)) throw BadRequestExeption("invalid booking id");
    const passenger = await passengermodel.findOne({ where: { userId: user.id } });
    const booking = passenger && (await bookingmodel.findOne({ where: { id: bookingId, passengerId: passenger.id } }));
    if (!booking) throw NotfoundExeption("Booking not found");
    return booking;
};

const lastArrival = async (bookingId) => {
    const [row] = await sequelize.query(
        `SELECT MAX(st."plannedAlightAt") AS "plannedEnd",
                MAX(COALESCE(t.end_time, t.start_time)) AS "tripEnd"
           FROM booking_segments s
           LEFT JOIN booking_segment_stops st ON st."bookingSegmentId" = s.id
           LEFT JOIN trips t ON t.id = s."tripId"
          WHERE s."bookingId" = :bookingId`,
        { replacements: { bookingId }, type: sequelize.QueryTypes.SELECT }
    );
    if (row?.plannedEnd) return new Date(row.plannedEnd);
    return row?.tripEnd ? new Date(row.tripEnd) : null;
};

export const canReview = async (booking) => {
    if (booking.status === BookingStatusEnum.COMPLETED) return true;
    if (booking.status !== BookingStatusEnum.CONFIRMED) return false;
    const end = await lastArrival(booking.id);
    return Boolean(end && end <= new Date());
};

export const createReview = async (user, bookingId, body = {}) => {
    const booking = await ownBooking(user, bookingId);
    const rating = Number(body?.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw BadRequestExeption("rating must be an integer from 1 to 5");
    const comment = body?.comment;
    if (comment !== undefined && comment !== null && (typeof comment !== "string" || comment.length > 1000)) {
        throw BadRequestExeption("comment must be text up to 1000 characters");
    }
    if (!(await canReview(booking))) throw conflictExeption("You can review the trip after it is completed");
    if (await tripreviewmodel.findOne({ where: { bookingId } })) throw conflictExeption("This trip is already reviewed");

    return await tripreviewmodel.create({ userId: user.id, bookingId, rating, comment: comment?.trim() || null });
};

export const getReview = async (user, bookingId) => {
    const booking = await ownBooking(user, bookingId);
    const review = await tripreviewmodel.findOne({ where: { bookingId } });
    return { review, canReview: !review && (await canReview(booking)) };
};

export const listMyReviews = async (user) => ({
    reviews: await tripreviewmodel.findAll({ where: { userId: user.id }, order: [["createdAt", "DESC"]], limit: 100 })
});

export const listReviews = async (query = {}) => {
    const where = {};
    const min = query.minRating === undefined ? 1 : Number(query.minRating);
    const max = query.maxRating === undefined ? 5 : Number(query.maxRating);
    if (![min, max].every((n) => Number.isInteger(n) && n >= 1 && n <= 5) || min > max) {
        throw BadRequestExeption("minRating and maxRating must be integers from 1 to 5");
    }
    where.rating = { [Op.between]: [min, max] };
    if (query.withComment === "true") where.comment = { [Op.ne]: null };

    const limit = Math.min(Math.max(parseInt(query.limit) || 50, 1), 200);
    const page = Math.max(parseInt(query.page) || 1, 1);
    const [{ rows, count }, [stats]] = await Promise.all([
        tripreviewmodel.findAndCountAll({
            where,
            include: [{ model: usermodel, as: "user", attributes: ["id", "email", "firstName", "lastName"] }],
            order: [["createdAt", "DESC"]],
            limit,
            offset: (page - 1) * limit
        }),
        sequelize.query(
            `SELECT COUNT(*) AS count, ROUND(AVG(rating)::numeric, 2) AS average,
                    COUNT(*) FILTER (WHERE rating = 1) AS r1, COUNT(*) FILTER (WHERE rating = 2) AS r2,
                    COUNT(*) FILTER (WHERE rating = 3) AS r3, COUNT(*) FILTER (WHERE rating = 4) AS r4,
                    COUNT(*) FILTER (WHERE rating = 5) AS r5
               FROM trip_reviews`,
            { type: sequelize.QueryTypes.SELECT }
        )
    ]);
    return {
        summary: {
            count: Number(stats.count),
            averageRating: stats.average === null ? null : Number(stats.average),
            distribution: { 1: Number(stats.r1), 2: Number(stats.r2), 3: Number(stats.r3), 4: Number(stats.r4), 5: Number(stats.r5) }
        },
        total: count,
        page,
        limit,
        reviews: rows
    };
};
