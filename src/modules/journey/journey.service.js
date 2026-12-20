import crypto from "node:crypto";
import { assertProfileComplete } from "../user/profile.service.js";
import jwt from "jsonwebtoken";
import { sequelize } from "../../db/connection.db.js";
import { bookingsegmentmodel, bookingsegmentstopmodel } from "../../db/model/index.js";
import { BookingStatusEnum, VehicleStatusEnum } from "../../common/enum/index.js";
import { applicationExeption, BadRequestExeption, conflictExeption } from "../../common/exceptions/error.exceptions.js";
import {
    ENC_KEY,
    JOURNEY_MAX_TRANSFERS,
    JOURNEY_PASS_EARLY_MINUTES,
    JOURNEY_PASS_EXTRA_MINUTES,
    JOURNEY_PROPOSAL_MINUTES,
    TRANSFER_BUFFER_MINUTES,
    JOURNEY_WALK_SPEED_M_MIN
} from "../config.js";
import { cancelBooking, createBooking, expireStaleBookings } from "../booking/booking.service.js";
import { payBooking } from "../payment/payment.service.js";
import { fareForLeg, loadNetwork, routeForLeg, searchPlaces } from "./network.js";
import { findPath, OBJECTIVES, resolvePlace, toLegs } from "./planner.js";

const MIN = 60000;
const MAX_LEGS = 4;
const round2 = (n) => Math.round(n * 100) / 100;
const iso = (ms) => new Date(ms);

export const suggestPlaces = async (query = {}) => {
    const q = String(query.q ?? "").trim();
    if (q.length < 1) throw BadRequestExeption("q is required");
    const network = await loadNetwork();
    return { places: searchPlaces(network, q, { limit: Math.min(parseInt(query.limit) || 10, 25) }) };
};

// كل الخطوط ومحطاتها بالترتيب (للواجهة: قوايم اختيار المحطات). بيانات عامة، مفيهاش حاجة خاصة بمستخدم
export const listLines = async (query = {}) => {
    const network = await loadNetwork();
    const modes = query.mode ? new Set(String(query.mode).toLowerCase().split(",").map((m) => m.trim()).filter(Boolean)) : null;
    const lines = [...network.groups.values()]
        .filter((g) => g.stations.length >= 2 && (!modes || modes.has(g.type)))
        .map((g) => ({
            key: g.key,
            mode: g.type,
            label: g.label,
            bookable: Boolean(g.route),
            fare: g.fare,
            stations: g.stations.map((st) => ({ id: st.id, name: st.name, nameAr: st.nameAr, status: st.status, lat: st.lat, lng: st.lng }))
        }))
        .sort((a, b) => a.mode.localeCompare(b.mode) || a.label.localeCompare(b.label, "en", { numeric: true }));
    return { modes: [...new Set(lines.map((l) => l.mode))], lines };
};

export const schedule = (legs, departAt) => {
    const out = [];
    let ready = departAt;
    let bookable = true;
    for (const leg of legs) {
        ready += (leg.walkBefore / JOURNEY_WALK_SPEED_M_MIN) * MIN + (out.length ? TRANSFER_BUFFER_MINUTES * MIN : 3 * MIN);
        if (!leg.route) bookable = false;
        const boardAt = ready;
        const alightAt = boardAt + leg.minutes * MIN;
        out.push({ leg, boardAt, alightAt });
        ready = alightAt;
    }
    return { scheduled: out, bookable };
};

export const describe = ({ scheduled, bookable }) => {
    const first = scheduled[0];
    const last = scheduled[scheduled.length - 1];
    const legs = scheduled.map(({ leg, boardAt, alightAt }, i) => ({
        position: i + 1,
        transportType: leg.route?.transportType ?? leg.group.type,
        line: leg.group.label,
        routeId: leg.route?.id ?? null,
        from: { id: leg.board.id, name: leg.board.name, nameAr: leg.board.nameAr, status: leg.board.status },
        to: { id: leg.alight.id, name: leg.alight.name, nameAr: leg.alight.nameAr, status: leg.alight.status },
        notYetOpened: !leg.board.opened || !leg.alight.opened || undefined,
        departureTime: iso(boardAt),
        arrivalTime: iso(alightAt),
        stops: leg.stops,
        distanceKm: round2(leg.km),
        durationMinutes: Math.round(leg.minutes),
        walkMetersBefore: Math.round(leg.walkBefore),
        price: leg.price
    }));
    const transfers = legs.length - 1;
    return {
        bookable,
        notYetOpened: scheduled.some(({ leg }) => !leg.board.opened || !leg.alight.opened) || undefined,
        note: bookable ? undefined : "This line is not linked to a route yet, so it cannot be booked",
        legs,
        transfers,
        totalPrice: round2(legs.reduce((s, l) => s + l.price, 0)),
        totalDistanceKm: round2(legs.reduce((s, l) => s + l.distanceKm, 0)),
        departureTime: iso(first.boardAt),
        arrivalTime: iso(last.alightAt),
        totalMinutes: Math.round((last.alightAt - first.boardAt) / MIN),
        pass: {
            note: "One QR for all legs",
            validFrom: iso(first.boardAt - JOURNEY_PASS_EARLY_MINUTES * MIN),
            validUntil: iso(last.alightAt + JOURNEY_PASS_EXTRA_MINUTES * MIN),
            rule: `Valid from ${JOURNEY_PASS_EARLY_MINUTES} min before the first leg until ${JOURNEY_PASS_EXTRA_MINUTES} min after the last arrival; once you have entered it stays valid until you exit the last leg`
        },
        key: legs.map((l) => `${l.from.id}>${l.to.id}`).join("|")
    };
};

const secret = () => {
    if (!ENC_KEY) throw new Error("ENC_KEY is required to sign journey proposals");
    return Buffer.from(ENC_KEY + ":journey-proposal-v2");
};

export const signProposal = (user, option) => jwt.sign(
    {
        sub: user.id,
        kind: "journey2",
        legs: option.legs.map((l) => ({ r: l.routeId, b: l.from.id, a: l.to.id, bt: l.departureTime.getTime(), at: l.arrivalTime.getTime() })),
        total: option.totalPrice
    },
    secret(),
    { algorithm: "HS256", expiresIn: JOURNEY_PROPOSAL_MINUTES * 60, jwtid: crypto.randomUUID() }
);

const inFlightProposals = new Set();

export const serviceVehicle = async (type) => {
    const plate = `SVC-${type}`;
    const find = async () => (await sequelize.query("SELECT id FROM vehicles WHERE plate_number = :plate", { replacements: { plate }, type: sequelize.QueryTypes.SELECT }))[0]?.id;
    let id = await find();
    if (id) return id;
    try {
        await sequelize.query(
            "INSERT INTO vehicles (plate_number, transport_type, capacity, status) VALUES (:plate, :type, 1000000, :status)",
            { replacements: { plate, type, status: VehicleStatusEnum.ACTIVE } }
        );
    } catch { }
    id = await find();
    if (!id) throw new Error("Could not prepare the service vehicle");
    return id;
};

export const removeTrips = async (ids) => {
    if (ids.length) await sequelize.query("DELETE FROM trips WHERE id IN (:ids)", { replacements: { ids } }).catch(() => {});
};

export const searchJourneys = async (user, body = {}) => {
    await expireStaleBookings();

    const maxTransfers = body.maxTransfers === undefined ? JOURNEY_MAX_TRANSFERS : body.maxTransfers;
    if (!Number.isInteger(maxTransfers) || maxTransfers < 0 || maxTransfers > MAX_LEGS - 1) {
        throw BadRequestExeption(`maxTransfers must be an integer between 0 and ${MAX_LEGS - 1}`);
    }

    let departAt = Date.now();
    if (body.departAt !== undefined) {
        departAt = new Date(body.departAt).getTime();
        if (Number.isNaN(departAt)) throw BadRequestExeption("departAt must be a valid date-time");
        departAt = Math.max(departAt, Date.now());
    }
    if (departAt > Date.now() + 14 * 24 * 60 * MIN) throw BadRequestExeption("departAt must be within the next 14 days");

    let types = null;
    if (body.modes !== undefined) {
        if (!Array.isArray(body.modes) || !body.modes.length) throw BadRequestExeption("modes must be a non-empty array");
        types = new Set(body.modes.map((m) => String(m).toLowerCase()));
    }

    const network = await loadNetwork();
    const from = resolvePlace(network, body.from, "from");
    const to = resolvePlace(network, body.to, "to");

    const fromNames = new Set(from.candidates.map((c) => c.station.name.toLowerCase()));
    if (to.candidates.every((c) => fromNames.has(c.station.name.toLowerCase())) && from.kind !== "coordinates") {
        throw BadRequestExeption("from and to must be different places");
    }

    const candidates = new Map();
    const consider = (path) => {
        if (!path) return;
        const legs = toLegs(path.steps);
        if (!legs.length || legs.length > MAX_LEGS || legs.length - 1 > maxTransfers) return;
        const key = legs.map((l) => `${l.board.id}>${l.alight.id}`).join("|");
        if (!candidates.has(key)) candidates.set(key, { legs, endWalk: path.endWalkMeters });
    };
    for (const objective of OBJECTIVES) {
        const base = findPath(network, from.candidates, to.candidates, objective, { types });
        consider(base);
        if (base) {
            const used = new Set(toLegs(base.steps).map((l) => l.group.key));
            for (const key of used) {
                consider(findPath(network, from.candidates, to.candidates, objective, { types, bannedGroups: new Set([key]) }));
            }
        }
    }
    if (!candidates.size) {
        return { from: from.label, to: to.label, options: [], note: "No connection found between these places" };
    }

    for (const c of candidates.values()) {
        for (const leg of c.legs) {
            leg.route = routeForLeg(network, leg);
            leg.price = fareForLeg(network, leg, leg.route);
        }
    }
    const options = [...candidates.values()]
        .map((c) => describe(schedule(c.legs, departAt)))
        .map((o, i) => ({ ...o, _i: i }));

    const bookables = options.filter((o) => o.bookable);
    const pool = bookables.length ? bookables : options;
    const pick = {
        cheapest: [...pool].sort((a, b) => a.totalPrice - b.totalPrice || a.arrivalTime - b.arrivalTime)[0],
        fastest: [...pool].sort((a, b) => a.arrivalTime - b.arrivalTime || a.totalPrice - b.totalPrice)[0],
        fewest_transfers: [...pool].sort((a, b) => a.transfers - b.transfers || a.arrivalTime - b.arrivalTime)[0]
    };
    const labelsByKey = new Map();
    for (const [label, o] of Object.entries(pick)) labelsByKey.set(o.key, [...(labelsByKey.get(o.key) ?? []), label]);

    const sorted = [...options].sort((a, b) => Number(b.bookable) - Number(a.bookable) || a.arrivalTime - b.arrivalTime).slice(0, 6);
    const result = sorted.map(({ _i, key, ...o }) => {
        const labels = labelsByKey.get(key) ?? [];
        const option = { ...o, labels };
        if (o.bookable) option.proposalToken = signProposal(user, o);
        return option;
    });

    return {
        from: from.label,
        to: to.label,
        didYouMean: { from: from.alternatives, to: to.alternatives },
        departAt: iso(departAt),
        proposalExpiresAt: iso(Date.now() + JOURNEY_PROPOSAL_MINUTES * 60000),
        options: result
    };
};

export const bookJourney = async (user, body = {}) => {
    await assertProfileComplete(user);
    const { proposalToken, payment } = body ?? {};
    if (typeof proposalToken !== "string" || !proposalToken) throw BadRequestExeption("proposalToken is required");

    let proposal;
    try {
        proposal = jwt.verify(proposalToken, secret(), { algorithms: ["HS256"] });
    } catch (error) {
        throw conflictExeption(error.name === "TokenExpiredError" ? "This proposal has expired, please search again" : "Invalid proposal");
    }
    if (proposal.kind !== "journey2" || proposal.sub !== user.id) throw conflictExeption("Invalid proposal");

    const jti = proposal.jti;
    if (jti) {
        if (inFlightProposals.has(jti)) throw conflictExeption("This journey is already being booked");
        const [existing] = await sequelize.query(
            `SELECT id FROM bookings WHERE "proposalJti" = :jti AND status NOT IN (:closed) LIMIT 1`,
            { replacements: { jti, closed: [BookingStatusEnum.CANCELLED, BookingStatusEnum.EXPIRED] }, type: sequelize.QueryTypes.SELECT }
        );
        if (existing) {
            throw applicationExeption({ Message: "This journey is already booked", options: { cause: { status: 409, isses: { bookingId: existing.id } } } });
        }
        inFlightProposals.add(jti);
    }
    try {
        return await bookProposal(user, proposal, payment);
    } finally {
        if (jti) inFlightProposals.delete(jti);
    }
};

const bookProposal = async (user, proposal, payment) => {
    const network = await loadNetwork();
    const legs = proposal.legs;

    const fares = legs.map((l) => {
        const b = network.stations.get(l.b);
        const a = network.stations.get(l.a);
        if (!b || !a || b.group !== a.group) throw conflictExeption("Invalid proposal");
        const leg = { board: b, alight: a, stops: Math.abs(a.index - b.index) };
        return fareForLeg(network, leg, routeForLeg(network, leg));
    });
    const total = round2(fares.reduce((x, y) => x + y, 0));
    if (total !== proposal.total) throw conflictExeption("The price changed since this proposal, please search again");

    const shift = Math.max(0, Date.now() + 2 * MIN - legs[0].bt);
    legs.forEach((l) => { l.bt += shift; l.at += shift; });

    const tripIds = [];
    try {
        for (const l of legs) {
            const route = network.routes.find((r) => r.id === l.r);
            if (!route) throw conflictExeption("Invalid proposal");
            const vehicleId = await serviceVehicle(route.transportType);
            const [rows] = await sequelize.query(
                "INSERT INTO trips (route_id, vehicle_id, start_time, end_time) VALUES (:routeId, :vehicleId, :start, :end) RETURNING id",
                { replacements: { routeId: route.id, vehicleId, start: new Date(l.bt), end: new Date(l.at) } }
            );
            tripIds.push(rows[0].id);
        }
    } catch (error) {
        await removeTrips(tripIds);
        throw error;
    }

    let booking;
    try {
        booking = await createBooking(user, { segments: tripIds.map((tripId) => ({ tripId })) }, { fares });
    } catch (error) {
        await removeTrips(tripIds);
        throw error;
    }

    try {
        if (proposal.jti) {
            await sequelize.query(`UPDATE bookings SET "proposalJti" = :jti WHERE id = :id`, { replacements: { jti: proposal.jti, id: booking.id } });
        }
        const segments = await bookingsegmentmodel.findAll({ where: { bookingId: booking.id }, order: [["position", "ASC"]] });
        if (segments.length !== legs.length) throw new Error("segments mismatch");
        await bookingsegmentstopmodel.bulkCreate(
            segments.map((segment, i) => {
                const b = network.stations.get(legs[i].b);
                const a = network.stations.get(legs[i].a);
                const [lo, hi] = a.index > b.index ? [b.index, a.index] : [a.index, b.index];
                const km = a.group.edgeKm.slice(lo, hi).reduce((x, y) => x + y, 0);
                return {
                    bookingSegmentId: segment.id,
                    boardStationId: b.id,
                    alightStationId: a.id,
                    boardName: b.name,
                    alightName: a.name,
                    plannedBoardAt: new Date(legs[i].bt),
                    plannedAlightAt: new Date(legs[i].at),
                    stops: Math.abs(a.index - b.index),
                    distanceKm: round2(km)
                };
            })
        );
    } catch (error) {
        await cancelBooking(user, booking.id).catch(() => {});
        throw error;
    }

    const next = { pay: `/payment/bookings/${booking.id}/pay`, holdExpiresAt: booking.expiresAt, qr: "Your single QR is issued right after payment: GET /journey/pass/booking/" + booking.id };
    if (!payment) return { booking, next };

    try {
        const paid = await payBooking(user, booking.id, payment);
        return { ...paid, next: { pass: `/journey/pass/booking/${booking.id}` } };
    } catch (error) {
        if (error.cause) {
            // السبب (card_declined / insufficient_wallet_balance ...) لازم يوصل للواجهة مع رقم الحجز
            const { status, isses, ...rest } = error.cause;
            error.cause = { status, isses: { ...rest, ...(isses ?? {}), bookingId: booking.id } };
        }
        throw error;
    }
};
