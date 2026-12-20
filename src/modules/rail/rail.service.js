// ENR train booking: search trains between two stations on a date (one way or round trip), show each train's
// classes with price and free seats, pick coach + seats per passenger, then book every leg at once
// (one booking, one QR) and pay through the normal payment flow.
import crypto from "node:crypto";
import { sequelize } from "../../db/connection.db.js";
import { bookingsegmentmodel, bookingsegmentstopmodel, railseatmodel } from "../../db/model/index.js";
import { BookingStatusEnum } from "../../common/enum/index.js";
import { applicationExeption, BadRequestExeption, conflictExeption, NotfoundExeption } from "../../common/exceptions/error.exceptions.js";
import { cancelBooking, createBooking, expireStaleBookings, getBooking } from "../booking/booking.service.js";
import { payBooking } from "../payment/payment.service.js";
import { removeTrips, serviceVehicle } from "../journey/journey.service.js";
import { ANCHOR_KM, ESTIMATED_FARES, RAIL_CLASSES, RAIL_FARES, RAIL_SOURCES, RAIL_STATIONS, RAIL_TRAINS, RAIL_TYPES } from "./rail.data.js";

const MIN = 60000;
const BOOK_AHEAD_DAYS = 30;
const MAX_PASSENGERS = 6;
const CLOSE_BEFORE_MIN = 15; // sales close 15 min before the train leaves the passenger's station
// Seats shown as already sold so a demo train is not empty (0 turns it off). They are not real bookings.
const SIMULATED_LOAD = Math.min(0.9, Math.max(0, Number(process.env.RAIL_SIMULATED_LOAD ?? 0.45)));
const ROUTE_ID = { north: 20, south: 21, both: 19 }; // routes: Cairo–Alexandria, Cairo–Aswan, ENR main network

const round5 = (n) => Math.max(5, Math.round(n / 5) * 5);
const round2 = (n) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------- Cairo dates and times
const TZ = "Africa/Cairo";
const offsetMinutes = (instant) => {
    const part = new Intl.DateTimeFormat("en-US", { timeZone: TZ, timeZoneName: "shortOffset" }).formatToParts(instant).find((p) => p.type === "timeZoneName")?.value ?? "GMT+2";
    const m = part.match(/GMT([+-])(\d+)(?::(\d+))?/);
    return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) : 0;
};
// "2026-12-05" + 1290 minutes (21:30) in Cairo -> Date
const cairoAt = (ymd, minutes) => {
    const [y, mo, d] = ymd.split("-").map(Number);
    const wall = Date.UTC(y, mo - 1, d) + minutes * MIN;
    let t = wall - offsetMinutes(new Date(wall - 120 * MIN)) * MIN;
    t = wall - offsetMinutes(new Date(t)) * MIN;
    return new Date(t);
};
const cairoToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
const addDays = (ymd, n) => new Date(Date.parse(ymd + "T12:00:00Z") + n * 1440 * MIN).toISOString().slice(0, 10);
const weekday = (ymd) => new Date(ymd + "T12:00:00Z").getUTCDay();
const hhmm = (minutes) => `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const validDate = (v, label) => {
    if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v + "T12:00:00Z"))) throw BadRequestExeption(`${label} must be a date like 2026-12-20`);
    const today = cairoToday();
    if (v < today) throw BadRequestExeption(`${label} cannot be in the past`);
    if (v > addDays(today, BOOK_AHEAD_DAYS)) throw BadRequestExeption(`Tickets can be booked up to ${BOOK_AHEAD_DAYS} days ahead`);
    return v;
};

// ---------------------------------------------------------------- stations, distance, fares, coaches
const station = (code) => {
    const s = RAIL_STATIONS[code];
    return s && { code, id: s.id, name: s.name, nameAr: s.nameAr };
};
const stationCode = (input, label) => {
    const v = String(input ?? "").trim();
    if (!v) throw BadRequestExeption(`${label} is required`);
    const up = v.toUpperCase();
    if (RAIL_STATIONS[up]) return up;
    const hit = Object.entries(RAIL_STATIONS).find(([, s]) => String(s.id) === v || s.name.toLowerCase() === v.toLowerCase() || s.nameAr === v);
    if (!hit) throw BadRequestExeption(`${label}: unknown railway station "${v}"`);
    return hit[0];
};
const distanceKm = (a, b) => {
    const A = RAIL_STATIONS[a], B = RAIL_STATIONS[b];
    const sameSide = A.side === B.side || A.side === "hub" || B.side === "hub";
    return sameSide ? Math.abs(A.km - B.km) : A.km + B.km;
};
const lineOf = (codes) => {
    const sides = new Set(codes.map((c) => RAIL_STATIONS[c].side).filter((s) => s !== "hub"));
    return sides.size > 1 ? "both" : [...sides][0] ?? "north";
};

const anchorsFor = (train, cls) => train.extra?.[cls] ?? RAIL_FARES[train.type]?.[cls] ?? null;
export const fareFor = (train, cls, km) => {
    const anchors = anchorsFor(train, cls);
    if (!anchors) return null;
    const [short, long] = anchors;
    const [kmShort, kmLong] = ANCHOR_KM;
    let v;
    if (short != null && long != null) {
        const perKm = (long - short) / (kmLong - kmShort);
        v = short - perKm * kmShort + perKm * km;
    } else if (long != null) v = (long * km) / kmLong;
    else v = (short * km) / kmShort;
    const floor = 0.3 * Math.min(short ?? Infinity, long ?? Infinity);
    return round5(Math.max(v, floor));
};

const seatsPerCoach = (cls) => RAIL_CLASSES[cls].rows * RAIL_CLASSES[cls].layout.reduce((a, b) => a + b, 0);
// coaches of a train in order: [{ coach: 1, cls: "first" }, ...]
const coachesOf = (train) => {
    const list = [...RAIL_TYPES[train.type].coaches];
    for (const cls of Object.keys(train.extra ?? {})) if (!list.some(([c]) => c === cls)) list.unshift([cls, 1]);
    const out = [];
    for (const [cls, n] of list) for (let i = 0; i < n; i++) out.push({ coach: out.length + 1, cls });
    return out;
};
const classesOf = (train) => [...new Set(coachesOf(train).map((c) => c.cls))];

// deterministic "already sold" seats for the demo (fuller as the day gets closer)
const simulatedTaken = (train, runDate, coach, seat) => {
    if (!SIMULATED_LOAD) return false;
    const daysAhead = Math.max(0, (Date.parse(runDate) - Date.parse(cairoToday())) / (1440 * MIN));
    const load = Math.max(0.1, SIMULATED_LOAD - daysAhead * 0.015);
    const h = crypto.createHash("sha1").update(`${train.number}|${runDate}|${coach}|${seat}`).digest();
    return h.readUInt32BE(0) / 0xffffffff < load;
};

// position of a station on a train today (booked seats keep their station codes, so this stays right when the
// timetable gets more stops); falls back to the stored position for a station the train no longer lists
const stopIndex = (trainNumber, code, stored) => {
    const i = RAIL_TRAINS.find((t) => t.number === String(trainNumber))?.stops.findIndex((s) => s.code === code) ?? -1;
    return i >= 0 ? i : stored;
};
const realTaken = async (trainNumber, runDate, fromIndex, toIndex, transaction) => sequelize.query(
    `SELECT rs.coach, rs.seat, rs."fromCode", rs."toCode", rs."fromIndex", rs."toIndex" FROM rail_seats rs JOIN bookings b ON b.id = rs."bookingId"
     WHERE rs."trainNumber" = :trainNumber AND rs."runDate" = :runDate AND b.status NOT IN (:closed)`,
    { replacements: { trainNumber, runDate, closed: [BookingStatusEnum.CANCELLED, BookingStatusEnum.EXPIRED] }, type: sequelize.QueryTypes.SELECT, transaction }
).then((rows) => new Set(rows
    .filter((r) => stopIndex(trainNumber, r.fromCode, r.fromIndex) < toIndex && fromIndex < stopIndex(trainNumber, r.toCode, r.toIndex))
    .map((r) => `${r.coach}-${r.seat}`)));

// ---------------------------------------------------------------- one train on one date between two stations
const findTrain = (number) => {
    const t = RAIL_TRAINS.find((x) => x.number === String(number));
    if (!t) throw NotfoundExeption(`Train ${number} is not in the timetable`);
    return t;
};
// the run of `train` that boards at `from` on `travelDate`, or null
const runOf = (train, from, to, travelDate) => {
    const i = train.stops.findIndex((s) => s.code === from);
    const j = train.stops.findIndex((s) => s.code === to);
    if (i < 0 || j <= i) return null;
    const board = train.stops[i], alight = train.stops[j];
    const runDate = addDays(travelDate, -Math.floor(board.dep / 1440));
    if (train.days && !train.days.includes(weekday(runDate))) return null;
    const departAt = cairoAt(runDate, board.dep);
    const arriveAt = cairoAt(runDate, alight.arr);
    return { train, i, j, runDate, travelDate, departAt, arriveAt, km: distanceKm(from, to) };
};

const describeRun = async (run) => {
    const { train, i, j } = run;
    const coaches = coachesOf(train);
    const taken = await realTaken(train.number, run.runDate, i, j);
    const classes = classesOf(train).map((cls) => {
        const list = coaches.filter((c) => c.cls === cls);
        let free = 0;
        for (const c of list) for (let s = 1; s <= seatsPerCoach(cls); s++) if (!taken.has(`${c.coach}-${s}`) && !simulatedTaken(train, run.runDate, c.coach, s)) free++;
        return {
            code: cls, name: RAIL_CLASSES[cls].name, nameAr: RAIL_CLASSES[cls].nameAr,
            price: fareFor(train, cls, run.km), estimatedPrice: ESTIMATED_FARES.has(cls) || undefined,
            available: free, coaches: list.map((c) => c.coach)
        };
    });
    const first = train.stops[0].code, last = train.stops[train.stops.length - 1].code;
    return {
        train: train.number,
        type: train.type, typeName: RAIL_TYPES[train.type].name, typeNameAr: RAIL_TYPES[train.type].nameAr,
        runsFrom: station(first), runsTo: station(last),
        from: station(train.stops[i].code), to: station(train.stops[j].code),
        travelDate: run.travelDate, runDate: run.runDate,
        departTime: hhmm(train.stops[i].dep), arriveTime: hhmm(train.stops[j].arr),
        departAt: run.departAt, arriveAt: run.arriveAt,
        arrivesNextDay: Math.floor(train.stops[j].arr / 1440) - Math.floor(train.stops[i].dep / 1440) || undefined,
        durationMinutes: Math.round((run.arriveAt - run.departAt) / MIN),
        distanceKm: run.km,
        stops: train.stops.slice(i, j + 1).map((s) => ({ ...station(s.code), time: hhmm(s === train.stops[i] ? s.dep : s.arr) })),
        days: train.days ?? undefined,
        // times at these stations are estimated (the published timetable only gives the end stations)
        estimatedTimes: train.stops.slice(i, j + 1).some((s) => s.est) || undefined,
        classes
    };
};

// ---------------------------------------------------------------- public API
export const listStations = () => ({
    stations: Object.keys(RAIL_STATIONS).map((code) => ({ ...station(code), trains: RAIL_TRAINS.filter((t) => t.stops.some((s) => s.code === code)).length })),
    sources: RAIL_SOURCES
});

// train numbers for the "train number" list: optionally only those between two stations and/or with a class
// (GET /rail/trains?from=CAI&to=ALX&class=first). `availableClasses` = the classes the trains between the two
// stations have, so the page can show which classes exist on that route.
export const listTrains = (query = {}) => {
    const from = query.from ? stationCode(query.from, "from") : null;
    const to = query.to ? stationCode(query.to, "to") : null;
    const cls = query.class && query.class !== "all" ? String(query.class) : null;
    if (cls && !RAIL_CLASSES[cls]) throw BadRequestExeption("Unknown class");
    const onRoute = RAIL_TRAINS.map((t) => {
        const i = from ? t.stops.findIndex((s) => s.code === from) : 0;
        const j = to ? t.stops.findIndex((s) => s.code === to) : t.stops.length - 1;
        return i >= 0 && j > i ? { t, i, j } : null;
    }).filter(Boolean);
    // no direct train between the two stations: the search offers trips with one change, so every class of the
    // trains that serve those stations can be chosen
    const withChange = Boolean(from && to && !onRoute.length);
    const availableClasses = withChange
        ? [...new Set(RAIL_TRAINS.filter((t) => t.stops.some((s) => s.code === from || s.code === to)).flatMap(classesOf))]
        : [...new Set(onRoute.flatMap(({ t }) => classesOf(t)))];
    const trains = onRoute.filter(({ t }) => !cls || classesOf(t).includes(cls)).map(({ t, i, j }) => ({
        number: t.number, type: t.type, typeName: RAIL_TYPES[t.type].name, typeNameAr: RAIL_TYPES[t.type].nameAr,
        from: station(t.stops[0].code), to: station(t.stops[t.stops.length - 1].code), departTime: hhmm(t.stops[0].dep),
        // departure / arrival at the chosen stations (when given)
        boardTime: hhmm(t.stops[i].dep), alightTime: hhmm(t.stops[j].arr),
        classes: classesOf(t), days: t.days ?? undefined
    }));
    return {
        trains, availableClasses, withChange,
        classes: Object.entries(RAIL_CLASSES).map(([code, c]) => ({ code, name: c.name, nameAr: c.nameAr })),
        types: Object.entries(RAIL_TYPES).map(([code, t]) => ({ code, name: t.name, nameAr: t.nameAr }))
    };
};

// with a class chosen only that class is shown on each train
const keepClass = (list, cls) => (cls ? list.filter((t) => t.classes.some((c) => c.code === cls)).map((t) => ({ ...t, classes: t.classes.filter((c) => c.code === cls) })) : list);
const cairoDate = (instant) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(instant);
const MIN_CHANGE_MIN = 20, MAX_CHANGE_MIN = 8 * 60, MAX_CONNECTIONS = 12;

// no direct train between the two stations: trips with one change (train A to a station both trains stop at, then
// train B from there). Each connection is booked as two legs in one booking (one QR).
export const connectionsFor = async (from, to, date, { cls, passengers }) => {
    const sellable = (r) => r && r.departAt.getTime() > Date.now() + CLOSE_BEFORE_MIN * MIN;
    const pairs = [];
    for (const A of RAIL_TRAINS) {
        const i = A.stops.findIndex((s) => s.code === from);
        if (i < 0) continue;
        for (const stop of A.stops.slice(i + 1)) {
            const via = stop.code;
            if (via === to) continue;
            // no going back the other way to change trains (e.g. Sidi Gaber -> Alexandria -> Sohag)
            if (distanceKm(via, to) >= distanceKm(from, to) || distanceKm(from, via) >= distanceKm(from, to)) continue;
            const a = runOf(A, from, via, date);
            if (!sellable(a)) continue;
            let best = null;
            for (const B of RAIL_TRAINS) {
                if (B === A) continue;
                for (const d of [cairoDate(a.arriveAt), addDays(cairoDate(a.arriveAt), 1)]) {
                    const b = runOf(B, via, to, d);
                    if (!b) continue;
                    const wait = (b.departAt - a.arriveAt) / MIN;
                    if (wait >= MIN_CHANGE_MIN && wait <= MAX_CHANGE_MIN && (!best || b.arriveAt < best.arriveAt)) best = b;
                }
            }
            if (best) pairs.push([a, best]);
        }
    }
    // the earliest arrival for every first train, then the best ones overall
    const byFirst = new Map();
    for (const [a, b] of pairs) {
        const k = `${a.train.number}|${a.runDate}`;
        if (!byFirst.has(k) || b.arriveAt < byFirst.get(k)[1].arriveAt) byFirst.set(k, [a, b]);
    }
    const chosen = [...byFirst.values()].sort((x, y) => x[1].arriveAt - y[1].arriveAt || x[0].departAt - y[0].departAt).slice(0, MAX_CONNECTIONS);
    const out = [];
    for (const [a, b] of chosen) {
        const [A, B] = await Promise.all([describeRun(a), describeRun(b)]);
        // one class on both trains when they share it, otherwise every combination (e.g. third A/C + first)
        const shared = A.classes.filter((c) => B.classes.some((d) => d.code === c.code));
        let combos = shared.length
            ? shared.map((c) => [c, B.classes.find((d) => d.code === c.code)])
            : A.classes.flatMap((c) => B.classes.map((d) => [c, d]));
        if (cls) combos = combos.filter(([c, d]) => c.code === cls && d.code === cls);
        if (!combos.length) continue;
        const classes = combos.map(([c, d]) => ({
            code: c.code === d.code ? c.code : `${c.code}+${d.code}`,
            name: c.code === d.code ? c.name : `${c.name} + ${d.name}`,
            nameAr: c.code === d.code ? c.nameAr : `${c.nameAr} + ${d.nameAr}`,
            price: c.price + d.price, estimatedPrice: c.estimatedPrice || d.estimatedPrice || undefined,
            available: Math.min(c.available, d.available), parts: [c, d]
        }));
        out.push({
            connection: true, train: `${A.train} + ${B.train}`, via: B.from,
            changeMinutes: Math.round((b.departAt - a.arriveAt) / MIN),
            type: A.type, typeName: `${A.typeName} + ${B.typeName}`, typeNameAr: `${A.typeNameAr} + ${B.typeNameAr}`,
            from: A.from, to: B.to, travelDate: A.travelDate,
            departTime: A.departTime, arriveTime: B.arriveTime, departAt: A.departAt, arriveAt: B.arriveAt,
            arrivesNextDay: Math.round((Date.parse(cairoDate(b.arriveAt)) - Date.parse(cairoDate(a.departAt))) / (1440 * MIN)) || undefined,
            durationMinutes: Math.round((b.arriveAt - a.departAt) / MIN),
            distanceKm: A.distanceKm + B.distanceKm,
            stops: [...A.stops, ...B.stops.slice(1)],
            estimatedTimes: A.estimatedTimes || B.estimatedTimes || undefined,
            legs: [A, B], classes
        });
    }
    return out;
};

const searchOneWay = async (from, to, date, { train, cls, passengers }) => {
    const now = Date.now();
    const runs = RAIL_TRAINS
        .filter((t) => !train || t.number === String(train))
        .map((t) => runOf(t, from, to, date))
        .filter((r) => r && r.departAt.getTime() > now + CLOSE_BEFORE_MIN * MIN)
        .sort((a, b) => a.departAt - b.departAt);
    let list = keepClass(await Promise.all(runs.map(describeRun)), cls);
    // no direct train left that day: offer trips with one change
    if (!list.length && !train) list = await connectionsFor(from, to, date, { cls, passengers });
    for (const t of list) for (const c of t.classes) {
        c.enough = c.available >= passengers;
        for (const p of c.parts ?? []) p.enough = p.available >= passengers;
    }
    return list;
};

export const searchTrains = async (query = {}) => {
    const from = stationCode(query.from, "from");
    const to = stationCode(query.to, "to");
    if (from === to) throw BadRequestExeption("Departure and arrival stations must be different");
    const tripType = query.tripType === "round" || query.returnDate ? "round" : "oneway";
    const date = validDate(query.date, "date");
    const passengers = Number(query.passengers ?? 1);
    if (!Number.isInteger(passengers) || passengers < 1 || passengers > MAX_PASSENGERS) throw BadRequestExeption(`passengers must be 1-${MAX_PASSENGERS}`);
    const cls = query.class && query.class !== "all" ? String(query.class) : null;
    if (cls && !RAIL_CLASSES[cls]) throw BadRequestExeption("Unknown class");
    const train = query.train ? String(query.train).trim() : null;

    await expireStaleBookings();
    const outbound = await searchOneWay(from, to, date, { train, cls, passengers });
    let back;
    if (tripType === "round") {
        const returnDate = validDate(query.returnDate, "returnDate");
        if (returnDate < date) throw BadRequestExeption("The return date must be on or after the departure date");
        back = await searchOneWay(to, from, returnDate, { train: query.returnTrain ? String(query.returnTrain) : null, cls, passengers });
    }
    return {
        tripType, from: station(from), to: station(to), date, returnDate: query.returnDate ?? undefined, passengers,
        outbound, return: back,
        note: "Times and fares from the ENR timetable as published in the press (Dec 2026). Sleeper prices are estimates.",
        sources: RAIL_SOURCES
    };
};

export const seatMap = async (query = {}) => {
    const train = findTrain(query.train);
    const from = stationCode(query.from, "from"), to = stationCode(query.to, "to");
    const date = validDate(query.date, "date");
    const run = runOf(train, from, to, date);
    if (!run) throw NotfoundExeption(`Train ${train.number} does not run from ${from} to ${to} on ${date}`);
    const taken = await realTaken(train.number, run.runDate, run.i, run.j);
    const coaches = coachesOf(train).filter((c) => !query.class || c.cls === query.class).map((c) => {
        const k = RAIL_CLASSES[c.cls];
        const seats = [];
        for (let s = 1; s <= seatsPerCoach(c.cls); s++) seats.push({ seat: s, taken: taken.has(`${c.coach}-${s}`) || simulatedTaken(train, run.runDate, c.coach, s) });
        return { coach: c.coach, class: c.cls, className: k.name, classNameAr: k.nameAr, layout: k.layout, rows: k.rows, berths: !!k.berths, price: fareFor(train, c.cls, run.km), seats };
    });
    return { train: train.number, from: station(from), to: station(to), date, runDate: run.runDate, coaches };
};

// body: { passengers, legs: [{ direction, train, date, from, to, class, seats: [{ coach, seat }] }], payment? }
export const bookTrains = async (user, body = {}) => {
    const passengers = Number(body.passengers ?? 1);
    if (!Number.isInteger(passengers) || passengers < 1 || passengers > MAX_PASSENGERS) throw BadRequestExeption(`passengers must be 1-${MAX_PASSENGERS}`);
    const legsIn = Array.isArray(body.legs) ? body.legs : [];
    // one train per direction, or two when the trip has a change (in order: outbound legs, then return legs)
    if (legsIn.length < 1 || legsIn.length > 4) throw BadRequestExeption("Give 1-4 legs: the outbound train(s), then the return train(s)");

    const legs = legsIn.map((l, n) => {
        const train = findTrain(l.train);
        const from = stationCode(l.from, "from"), to = stationCode(l.to, "to");
        const date = validDate(l.date, "date");
        const run = runOf(train, from, to, date);
        if (!run) throw BadRequestExeption(`Train ${train.number} does not run from ${from} to ${to} on ${date}`);
        if (run.departAt.getTime() <= Date.now() + CLOSE_BEFORE_MIN * MIN) throw conflictExeption(`Train ${train.number} has already left or sales are closed`);
        const cls = String(l.class ?? "");
        const coaches = coachesOf(train).filter((c) => c.cls === cls);
        if (!coaches.length) throw BadRequestExeption(`Train ${train.number} has no ${cls || "such"} class`);
        const seats = Array.isArray(l.seats) ? l.seats.map((s) => ({ coach: Number(s.coach), seat: Number(s.seat) })) : [];
        if (seats.length !== passengers) throw BadRequestExeption(`Choose ${passengers} seat${passengers > 1 ? "s" : ""} on train ${train.number}`);
        const keys = new Set();
        for (const s of seats) {
            if (!coaches.some((c) => c.coach === s.coach) || !Number.isInteger(s.seat) || s.seat < 1 || s.seat > seatsPerCoach(cls)) throw BadRequestExeption(`Coach ${s.coach} seat ${s.seat} is not a ${cls} seat on train ${train.number}`);
            const k = `${s.coach}-${s.seat}`;
            if (keys.has(k)) throw BadRequestExeption("The same seat was chosen twice");
            if (simulatedTaken(train, run.runDate, s.coach, s.seat)) throw conflictExeption(`Coach ${s.coach} seat ${s.seat} is already taken, choose another`);
            keys.add(k);
        }
        const price = fareFor(train, cls, run.km);
        const direction = l.direction === "return" || (l.direction === undefined && legsIn.length === 2 && n === 1) ? "return" : "outbound";
        return { n, direction, train, from, to, cls, run, seats, price, total: round2(price * passengers) };
    });
    for (let n = 1; n < legs.length; n++) {
        const prev = legs[n - 1], cur = legs[n];
        if (prev.direction === "return" && cur.direction === "outbound") throw BadRequestExeption("Give the outbound train(s) first, then the return train(s)");
        if (cur.run.departAt <= prev.run.arriveAt) {
            throw BadRequestExeption(cur.direction === prev.direction ? `Train ${cur.train.number} must leave after train ${prev.train.number} arrives` : "The return train must leave after the outbound train arrives");
        }
        if (cur.direction === prev.direction && cur.from !== prev.to) throw BadRequestExeption(`Train ${cur.train.number} must leave from the station where train ${prev.train.number} arrives`);
    }
    await expireStaleBookings();
    for (const l of legs) {
        // checked again under a lock after the booking is made; this catches the usual case without creating anything
        const taken = await realTaken(l.train.number, l.run.runDate, l.run.i, l.run.j);
        const clash = l.seats.find((s) => taken.has(`${s.coach}-${s.seat}`));
        if (clash) throw conflictExeption(`Coach ${clash.coach} seat ${clash.seat} on train ${l.train.number} is already taken, choose another`);
    }

    // trips -> booking (same flow as every other ARRIVE booking: hold, pay, one QR)
    const tripIds = [];
    try {
        const vehicleId = await serviceVehicle("enr");
        for (const l of legs) {
            const [rows] = await sequelize.query(
                "INSERT INTO trips (route_id, vehicle_id, start_time, end_time) VALUES (:routeId, :vehicleId, :start, :end) RETURNING id",
                { replacements: { routeId: ROUTE_ID[lineOf([l.from, l.to])], vehicleId, start: l.run.departAt, end: l.run.arriveAt } }
            );
            tripIds.push(rows[0].id);
        }
    } catch (error) {
        await removeTrips(tripIds);
        throw error;
    }
    let booking;
    try {
        booking = await createBooking(user, { segments: tripIds.map((tripId) => ({ tripId })) }, { fares: legs.map((l) => l.total) });
    } catch (error) {
        await removeTrips(tripIds);
        throw error;
    }

    try {
        const segments = await bookingsegmentmodel.findAll({ where: { bookingId: booking.id }, order: [["position", "ASC"]] });
        await sequelize.transaction(async (transaction) => {
            // one train run at a time: two people cannot take the same seat
            for (const key of [...new Set(legs.map((l) => `rail:${l.train.number}:${l.run.runDate}`))].sort()) {
                await sequelize.query("SELECT pg_advisory_xact_lock(hashtext(:key))", { replacements: { key }, transaction });
            }
            for (const l of legs) {
                const taken = await realTaken(l.train.number, l.run.runDate, l.run.i, l.run.j, transaction);
                const clash = l.seats.find((s) => taken.has(`${s.coach}-${s.seat}`));
                if (clash) throw conflictExeption(`Coach ${clash.coach} seat ${clash.seat} on train ${l.train.number} was just taken, choose another`);
            }
            await railseatmodel.bulkCreate(legs.flatMap((l) => l.seats.map((s) => ({
                bookingId: booking.id, bookingSegmentId: segments[l.n]?.id, direction: l.direction,
                trainNumber: l.train.number, trainType: l.train.type, runDate: l.run.runDate, travelDate: l.run.travelDate,
                classCode: l.cls, coach: s.coach, seat: s.seat, fromCode: l.from, toCode: l.to, fromIndex: l.run.i, toIndex: l.run.j, price: l.price
            }))), { transaction });
            await bookingsegmentstopmodel.bulkCreate(legs.map((l) => ({
                bookingSegmentId: segments[l.n].id,
                boardStationId: RAIL_STATIONS[l.from].id, alightStationId: RAIL_STATIONS[l.to].id,
                boardName: `${RAIL_STATIONS[l.from].name} · Train ${l.train.number}`, alightName: RAIL_STATIONS[l.to].name,
                plannedBoardAt: l.run.departAt, plannedAlightAt: l.run.arriveAt,
                stops: l.run.j - l.run.i, distanceKm: l.run.km
            })), { transaction });
        });
    } catch (error) {
        await cancelBooking(user, booking.id).catch(() => {});
        throw error;
    }

    const summary = legs.map((l) => ({
        direction: l.direction, train: l.train.number, type: l.train.type, typeName: RAIL_TYPES[l.train.type].name, typeNameAr: RAIL_TYPES[l.train.type].nameAr,
        class: l.cls, className: RAIL_CLASSES[l.cls].name, classNameAr: RAIL_CLASSES[l.cls].nameAr,
        from: station(l.from), to: station(l.to), departAt: l.run.departAt, arriveAt: l.run.arriveAt,
        seats: l.seats, pricePerPassenger: l.price, total: l.total
    }));
    const next = { pay: `/payment/bookings/${booking.id}/pay`, holdExpiresAt: booking.expiresAt };
    if (!body.payment) return { booking, rail: summary, next };
    try {
        const paid = await payBooking(user, booking.id, body.payment);
        return { ...paid, rail: summary, next: { pass: `/journey/pass/booking/${booking.id}` } };
    } catch (error) {
        if (error.cause) {
            const { status, isses, ...rest } = error.cause;
            error.cause = { status, isses: { ...rest, ...(isses ?? {}), bookingId: booking.id } };
        }
        throw error;
    }
};

// train, class, coach and seats per booking: Map(bookingId -> [outbound leg, return leg?]). Bookings without
// train seats are simply missing from the map.
export const railInfoFor = async (bookingIds) => {
    const out = new Map();
    if (!bookingIds.length) return out;
    const rows = await railseatmodel.findAll({ where: { bookingId: bookingIds }, order: [["coach", "ASC"], ["seat", "ASC"]], raw: true });
    for (const r of rows) {
        if (!out.has(r.bookingId)) out.set(r.bookingId, new Map());
        const legs = out.get(r.bookingId), key = `${r.direction}|${r.trainNumber}`;
        if (!legs.has(key)) {
            const train = RAIL_TRAINS.find((t) => t.number === r.trainNumber);
            r.fromIndex = stopIndex(r.trainNumber, r.fromCode, r.fromIndex);
            r.toIndex = stopIndex(r.trainNumber, r.toCode, r.toIndex);
            legs.set(key, {
                direction: r.direction, train: r.trainNumber, type: r.trainType, typeName: RAIL_TYPES[r.trainType]?.name, typeNameAr: RAIL_TYPES[r.trainType]?.nameAr,
                class: r.classCode, className: RAIL_CLASSES[r.classCode]?.name, classNameAr: RAIL_CLASSES[r.classCode]?.nameAr,
                from: station(r.fromCode), to: station(r.toCode), travelDate: r.travelDate,
                departTime: train ? hhmm(train.stops[r.fromIndex].dep) : undefined, arriveTime: train ? hhmm(train.stops[r.toIndex].arr) : undefined,
                arrivesNextDay: train ? Math.floor(train.stops[r.toIndex].arr / 1440) - Math.floor(train.stops[r.fromIndex].dep / 1440) || undefined : undefined,
                pricePerPassenger: Number(r.price), seats: []
            });
        }
        legs.get(key).seats.push({ coach: r.coach, seat: r.seat });
    }
    // outbound first, then return; within a direction (a trip with a change) in the order the trains leave
    const order = (l) => `${l.direction === "outbound" ? 0 : 1}|${l.travelDate}|${l.departTime ?? ""}`;
    for (const [id, legs] of out) out.set(id, [...legs.values()].sort((a, b) => order(a).localeCompare(order(b))));
    return out;
};

// the train, class, coach and seats of one booking
export const railDetails = async (user, bookingId) => {
    await getBooking(user, bookingId); // 404 / 403 if it is not this user's booking
    const legs = (await railInfoFor([bookingId])).get(bookingId);
    if (!legs) throw applicationExeption({ Message: "This booking has no train seats", options: { cause: { status: 404 } } });
    return { bookingId, legs };
};
