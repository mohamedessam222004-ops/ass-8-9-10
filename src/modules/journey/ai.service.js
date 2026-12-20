import { applicationExeption, BadRequestExeption } from "../../common/exceptions/error.exceptions.js";
import { AI_SERVICE_TIMEOUT_MS, AI_SERVICE_URL, JOURNEY_PROPOSAL_MINUTES } from "../config.js";
import { expireStaleBookings } from "../booking/booking.service.js";
import { describe, schedule, signProposal } from "./journey.service.js";
import { fareForLeg, haversine, loadNetwork, routeForLeg } from "./network.js";

const MIN = 60000;
const MAX_LEGS = 4;
const SAME_STATION_METERS = 150;
const round2 = (n) => Math.round(n * 100) / 100;

const serviceError = (status, message, isses = {}) =>
    applicationExeption({ Message: message, options: { cause: { status, isses } } });

const toAiPlace = (input, label) => {
    if (input === undefined || input === null || input === "") throw BadRequestExeption(`${label} is required`);
    if (typeof input === "number" || (typeof input === "string" && /^\d+$/.test(input.trim()))) return { catalog_id: Number(input) };
    if (typeof input === "string") return { name: input.trim() };
    if (typeof input !== "object") throw BadRequestExeption(`${label} is not a valid station, name or location`);

    const lon = input.lng ?? input.lon;
    if (input.lat !== undefined && lon !== undefined) {
        const lat = Number(input.lat);
        const lng = Number(lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw BadRequestExeption(`${label} coordinates are invalid`);
        return { lat, lon: lng };
    }
    const catalogId = input.catalog_id ?? input.catalogId ?? input.stationId ?? input.id;
    if (catalogId !== undefined) return { catalog_id: Number(catalogId) };
    if (input.node_id !== undefined) return { node_id: Number(input.node_id) };
    if (typeof input.name === "string" && input.name.trim()) return { name: input.name.trim(), ...(input.mode && { mode: String(input.mode) }) };
    throw BadRequestExeption(`${label} is not a valid station, name or location`);
};

const callAi = async (path, payload) => {
    let res;
    try {
        res = await fetch(`${AI_SERVICE_URL}${path}`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(AI_SERVICE_TIMEOUT_MS)
        });
    } catch (error) {
        const timeout = error.name === "TimeoutError";
        serviceError(503, timeout ? "The AI recommendation service timed out" : "The AI recommendation service is unavailable",
            { fallback: "POST /journey/search" });
    }
    const body = await res.json().catch(() => null);
    if (!res.ok) {
        const detail = body?.detail;
        const message = typeof detail === "string" ? detail
            : detail?.message ?? (Array.isArray(detail) ? detail.map((d) => d.msg).join("; ") : "AI service error");
        if (res.status === 404 || res.status === 422) serviceError(res.status === 422 ? 400 : 404, message, detail?.matches ? { matches: detail.matches } : {});
        serviceError(502, `AI service error: ${message}`);
    }
    return body;
};

const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9؀-ۿ]+/g, " ").trim();

const resolveRide = (network, l) => {
    const b0 = network.stations.get(l.from_catalog_id);
    const a0 = network.stations.get(l.to_catalog_id);
    if (b0?.group && b0.group === a0?.group) return { board: b0, alight: a0 };

    const fromNames = new Set([norm(l.from), b0 && norm(b0.name)].filter(Boolean));
    const toNames = new Set([norm(l.to), a0 && norm(a0.name)].filter(Boolean));
    const point = (p) => (Array.isArray(p) && p[0] != null ? { lat: Number(p[0]), lng: Number(p[1]) } : null);
    const fromPt = point(l.path?.[0]);
    const toPt = point(l.path?.[l.path.length - 1]);
    const near = (s, pt) => pt && s.lat !== null && haversine(s, pt) <= SAME_STATION_METERS;
    const find = (g, names, pt) => g.stations.find((s) => names.has(norm(s.name))) ?? g.stations.find((s) => near(s, pt));
    const mode = norm(l.mode);
    const matches = [];
    for (const g of network.groups.values()) {
        if (g.type !== mode) continue;
        const board = find(g, fromNames, fromPt);
        const alight = find(g, toNames, toPt);
        if (board && alight && board !== alight) matches.push({ board, alight, g });
    }
    const rank = ({ g }) => (g.route?.id === l.route_id ? 0 : g === b0?.group || g === a0?.group ? 1 : 2);
    return matches.sort((x, y) => rank(x) - rank(y))[0] ?? { board: b0, alight: a0 };
};

const toNodeLegs = (network, aiRoute) => {
    const legs = [];
    const rideOf = new Map(); // AI leg index -> { leg, merged }
    let walk = 0;
    let leadMinutes = 0;
    for (const [i, l] of aiRoute.legs.entries()) {
        if (l.kind !== "ride") {
            // walking before the first ride is timed by schedule() from walkBefore; only the taxi/microbus part is added here
            if (!legs.length && l.kind === "access") leadMinutes += Number(l.minutes) || 0;
            if (l.kind === "walk" || l.kind === "transfer") walk += (Number(l.distance_km) || 0) * 1000;
            continue;
        }
        const { board, alight } = resolveRide(network, l);
        if (!board || !alight) return { reason: `Station "${!board ? l.from : l.to}" is not linked to the booking catalog` };
        if (!board.group || !alight.group || !board.operating || !alight.operating) return { reason: `${!board.operating ? board.name : alight.name} is not open for booking (${!board.operating ? board.status : alight.status})` };
        if (board.group !== alight.group) return { reason: `${l.route} spans more than one bookable line` };
        const prev = legs[legs.length - 1];
        if (prev && prev.group === board.group && prev.alight === board && !walk) {
            if (alight === prev.board) return { reason: "This route goes back on itself" };
            rideOf.set(i, { leg: prev, merged: true });
            const [lo, hi] = prev.board.index < alight.index ? [prev.board.index, alight.index] : [alight.index, prev.board.index];
            Object.assign(prev, {
                alight,
                stops: hi - lo,
                km: board.group.edgeKm.slice(lo, hi).reduce((x, y) => x + y, 0),
                minutes: prev.minutes + (Number(l.ride_minutes) || Math.abs(board.group.cumMin[alight.index] - board.group.cumMin[board.index]))
            });
            continue;
        }
        const [lo, hi] = board.index < alight.index ? [board.index, alight.index] : [alight.index, board.index];
        legs.push({
            group: board.group,
            board,
            alight,
            stops: hi - lo,
            km: board.group.edgeKm.slice(lo, hi).reduce((x, y) => x + y, 0),
            minutes: Number(l.ride_minutes) || board.group.cumMin[hi] - board.group.cumMin[lo],
            walkBefore: walk
        });
        rideOf.set(i, { leg: legs[legs.length - 1], merged: false });
        walk = 0;
    }
    if (!legs.length) return { reason: "No vehicle legs in this route" };
    if (legs.length > MAX_LEGS) return { reason: `More than ${MAX_LEGS} legs cannot be booked in one journey` };
    return { legs, leadMinutes, rideOf };
};

// ---------------------------------------------------------------- step-by-step directions (like a maps app)
// walk -> wait -> ride (line, direction, stops) -> change -> ride -> walk -> arrive, each with a clock time.
// Booked rides take their times from the booking schedule; everything else comes from the AI estimate.
const stationByName = (network, name) => {
    if (!name) return null;
    if (!network.byName) {
        network.byName = new Map();
        for (const s of network.stations.values()) {
            // two stations can share a name (e.g. "العاصمة الإدارية" on the LRT and the High-Speed Rail): prefer the open one
            for (const key of [norm(s.name), norm(s.nameAr)]) {
                if (key && (!network.byName.has(key) || (s.opened && !network.byName.get(key).opened))) network.byName.set(key, s);
            }
        }
    }
    return network.byName.get(norm(String(name).replace(/\s+station$/i, ""))) ?? network.byName.get(norm(name)) ?? null;
};
const placeName = (network, name) => {
    if (!name) return null;
    const st = stationByName(network, name);
    return { name: st?.name ?? String(name), nameAr: st?.nameAr ?? null };
};
const stationRef = (s) => s && { name: s.name, nameAr: s.nameAr ?? null, lat: s.lat, lng: s.lng };
const iso = (ms) => new Date(ms).toISOString();
const mins = (m) => Math.max(1, Math.round(Number(m) || 0));

// readable line names in both languages, e.g. "Line 3 (Rod El Farag branch)" / "الخط التالت (فرع روض الفرج)"
const LINE_NAMES = {
    "Line 1": ["Line 1", "الخط الأول"], "Line 2": ["Line 2", "الخط التاني"], "Line 3": ["Line 3", "الخط التالت"],
    "West Nile": ["West Nile", "غرب النيل"], "East Nile": ["East Nile", "شرق النيل"], "Capital Train": ["Capital Train", "قطار العاصمة"],
    "Ring Road BRT": ["Ring Road", "الطريق الدائري"], "High-Speed Rail": ["High-Speed Rail", "القطار السريع"], "Main Network": ["Main line", "الخط الرئيسي"]
};
const BRANCH_NAMES = {
    rod_el_farag: ["Rod El Farag branch", "فرع روض الفرج"], cairo_university: ["Cairo University branch", "فرع جامعة القاهرة"],
    north_10th_ramadan: ["10th of Ramadan branch", "فرع العاشر من رمضان"], south_new_capital: ["New Capital branch", "فرع العاصمة الإدارية"],
    green_line: ["Green Line", "الخط الأخضر"], blue_line: ["Blue Line", "الخط الأزرق"], qena_red_sea: ["Qena – Red Sea line", "خط قنا – البحر الأحمر"]
};
export const lineNames = (g) => {
    const line = String(g.line ?? "").replace(/^[A-Za-z]+\s*-\s*/, "").trim();
    const base = LINE_NAMES[line] ?? [line, line];
    const branch = g.branch && g.branch !== "main" ? BRANCH_NAMES[g.branch] ?? [g.branch.replace(/_/g, " "), g.branch.replace(/_/g, " ")] : null;
    if (branch && g.type === "hsr") return { en: branch[0], ar: branch[1] };
    return branch ? { en: `${base[0]} (${branch[0]})`, ar: `${base[1]} (${branch[1]})` } : { en: base[0], ar: base[1] };
};

const buildDirections = (network, aiLegs, booking, departAt, ends) => {
    let steps = [];
    const lastIndex = aiLegs.length - 1;
    aiLegs.forEach((l, i) => {
        if (l.kind === "ride") {
            const m = booking?.rideOf.get(i);
            if (m?.merged) {
                // the same train carries on: drop the zero-distance "change" between the two parts
                while (steps.length && steps[steps.length - 1].type === "transfer") steps.pop();
                const prev = steps[steps.length - 1];
                if (prev?.type === "ride" && l.path) prev.path = [...(prev.path ?? []), ...l.path.slice(1)];
                return;
            }
            if (m) {
                const leg = m.leg, g = leg.group;
                const forward = leg.alight.index > leg.board.index;
                const between = forward ? g.stations.slice(leg.board.index + 1, leg.alight.index) : g.stations.slice(leg.alight.index + 1, leg.board.index).reverse();
                steps.push({
                    type: "ride", ref: leg, path: l.path ?? null, aiWait: Number(l.wait_minutes) || 0,
                    mode: g.type, line: g.label, lineName: lineNames(g),
                    toward: stationRef(forward ? g.stations[g.stations.length - 1] : g.stations[0]),
                    board: stationRef(leg.board), alight: stationRef(leg.alight),
                    stops: leg.stops, stopsBetween: between.map((x) => ({ name: x.name, nameAr: x.nameAr ?? null })),
                    price: leg.price
                });
            } else {
                steps.push({
                    type: "ride", mode: l.mode, line: l.route, lineName: { en: l.route, ar: l.route },
                    board: placeName(network, l.from), alight: placeName(network, l.to),
                    stops: l.stops, waitMinutes: Number(l.wait_minutes) || 0, rideMinutes: Number(l.ride_minutes) || 0,
                    price: l.fare_egp ?? null, path: l.path ?? null
                });
            }
            return;
        }
        const minutes = Number(l.minutes) || 0;
        const meters = Math.round((Number(l.distance_km) || 0) * 1000);
        if (l.kind === "transfer") {
            steps.push({ type: "transfer", minutes, meters, from: placeName(network, l.from), to: placeName(network, l.to), path: l.path ?? null });
            return;
        }
        // walk / access (taxi or microbus) between the user's place and a station
        const toStation = i < lastIndex && !!l.to;
        const station = l.station_lat != null ? [l.station_lat, l.station_lon] : null;
        const end = toStation ? ends.from : ends.to;
        steps.push({
            type: l.kind === "access" ? "road" : "walk",
            minutes, meters,
            fareEstimate: l.kind === "access" ? Number(l.fare_egp) || 0 : undefined,
            from: toStation ? end.place : placeName(network, l.from),
            to: toStation ? placeName(network, l.to) : end.place,
            toStation,
            path: station && end.point ? (toStation ? [end.point, station] : [station, end.point]) : null
        });
    });

    // a "change" before the first ride or after the last one is really a walk to / from a station
    const rides = steps.map((s, i) => (s.type === "ride" ? i : -1)).filter((i) => i >= 0);
    const firstRide = rides[0] ?? steps.length, lastRide = rides[rides.length - 1] ?? -1;
    steps.forEach((s, i) => {
        if (s.type === "transfer" && (i < firstRide || i > lastRide)) Object.assign(s, { type: "walk", toStation: i < firstRide });
    });
    // "taxi to Giza station" then "walk 10 m to Giza station": one step is enough
    steps = steps.filter((s, i) => {
        const prev = steps[i - 1];
        if (s.type !== "walk" || !prev || prev.type === "ride" || prev.to?.name !== s.to?.name) return true;
        prev.minutes += s.minutes;
        return false;
    });
    // changing lines at the same station still gets its own step
    steps = steps.flatMap((s, i) => (s.type === "ride" && steps[i - 1]?.type === "ride"
        ? [{ type: "transfer", minutes: 0, meters: 0, from: steps[i - 1].alight, to: s.board, path: null }, s]
        : [s]));

    const timeOf = new Map((booking?.scheduled ?? []).map((s) => [s.leg, s]));
    let t = departAt;
    let walking = 0;
    for (const s of steps) {
        if (s.type !== "ride") {
            s.startAt = iso(t);
            t += s.minutes * MIN;
            s.endAt = iso(t);
            if (s.type !== "road") walking += s.minutes;
            s.minutes = s.minutes ? mins(s.minutes) : 0;
            continue;
        }
        if (s.ref) {
            const sch = timeOf.get(s.ref);
            const boardAt = sch ? Math.max(sch.boardAt, t) : t + s.aiWait * MIN;
            const alightAt = sch ? Math.max(sch.alightAt, boardAt + s.ref.minutes * MIN) : boardAt + s.ref.minutes * MIN;
            Object.assign(s, {
                waitMinutes: Math.max(0, Math.round((boardAt - t) / MIN)),
                rideMinutes: mins((alightAt - boardAt) / MIN),
                startAt: iso(boardAt), endAt: iso(alightAt)
            });
            delete s.ref; delete s.aiWait;
            t = alightAt;
        } else {
            const boardAt = t + s.waitMinutes * MIN;
            t = boardAt + s.rideMinutes * MIN;
            Object.assign(s, { waitMinutes: Math.round(s.waitMinutes), rideMinutes: mins(s.rideMinutes), startAt: iso(boardAt), endAt: iso(t) });
        }
    }
    steps.push({ type: "arrive", to: ends.to.place, at: iso(t) });
    return { leaveAt: iso(departAt), arriveAt: iso(t), totalMinutes: Math.round((t - departAt) / MIN), walkingMinutes: Math.round(walking), steps };
};

// what to call the start / end of the trip in the directions
const endOf = (network, input, which) => {
    const label = input && typeof input === "object" ? (input.label ?? input.name) : null;
    const lon = input?.lng ?? input?.lon;
    if (input && typeof input === "object" && input.lat !== undefined && lon !== undefined) {
        const fallback = which === "from" ? { name: "Your location", nameAr: "موقعك" } : { name: "Your destination", nameAr: "وجهتك" };
        return { point: [Number(input.lat), Number(lon)], place: label ? { name: String(label), nameAr: null } : fallback };
    }
    const id = typeof input === "object" && input ? (input.catalog_id ?? input.catalogId ?? input.stationId ?? input.id) : input;
    const st = /^\d+$/.test(String(id ?? "").trim()) ? network.stations.get(Number(id)) : null;
    return { point: null, place: st ? { name: st.name, nameAr: st.nameAr ?? null } : placeName(network, label ?? input ?? "") };
};

export const recommendJourneys = async (user, body = {}) => {
    await expireStaleBookings();

    let departAt = Date.now();
    if (body.departAt !== undefined) {
        departAt = new Date(body.departAt).getTime();
        if (Number.isNaN(departAt)) throw BadRequestExeption("departAt must be a valid date-time");
        departAt = Math.max(departAt, Date.now());
    }
    if (departAt > Date.now() + 14 * 24 * 60 * MIN) throw BadRequestExeption("departAt must be within the next 14 days");

    const preferences = body.preferences && typeof body.preferences === "object" ? { ...body.preferences } : {};
    if (body.maxTransfers !== undefined) preferences.max_transfers = body.maxTransfers;

    const network = await loadNetwork();
    // a station typed by its Arabic or English name goes to the AI by its English name, so names
    // corrected in our catalog (e.g. "العاصمة الإدارية") still match the AI service's copy of the network
    const aiPlace = (input, label) => {
        const place = toAiPlace(input, label);
        const st = place.name && stationByName(network, place.name);
        return st ? { ...place, name: st.name } : place;
    };
    const ai = await callAi("/recommend", {
        origin: aiPlace(body.from, "from"),
        destination: aiPlace(body.to, "to"),
        departure_time: new Date(departAt - new Date(departAt).getTimezoneOffset() * MIN).toISOString().slice(0, 19),
        preferences,
        max_candidates: body.maxOptions ?? 6,
        user_id: user.id
    });

    const ends = { from: endOf(network, body.from, "from"), to: endOf(network, body.to, "to") };
    const options = (ai.routes ?? []).map((r) => {
        const aiInfo = {
            rank: r.rank,
            score: r.score,
            badges: r.badges ?? [],
            explanation: { en: r.explanation_en, ar: r.explanation_ar },
            estimatedMinutes: r.total_minutes,
            walkingMinutes: r.walking_minutes,
            modes: r.modes,
            legs: r.legs
        };
        const mapped = toNodeLegs(network, r);
        if (!mapped.legs) return { bookable: false, note: mapped.reason, ai: aiInfo, directions: buildDirections(network, r.legs ?? [], null, departAt, ends) };

        for (const leg of mapped.legs) {
            leg.route = routeForLeg(network, leg);
            leg.price = fareForLeg(network, leg, leg.route);
        }
        const scheduled = schedule(mapped.legs, departAt + mapped.leadMinutes * MIN);
        const { key, ...option } = describe(scheduled);
        const accessFare = round2(r.legs.filter((l) => l.kind === "access").reduce((s, l) => s + (Number(l.fare_egp) || 0), 0));
        if (option.bookable) option.proposalToken = signProposal(user, option);
        const directions = buildDirections(network, r.legs ?? [], { rideOf: mapped.rideOf, scheduled: scheduled.scheduled }, departAt, ends);
        return { ...option, directions, labels: aiInfo.badges, accessFareEstimate: accessFare || undefined, ai: aiInfo };
    });

    return {
        source: "ai",
        recommendationId: ai.recommendation_id,
        departAt: new Date(departAt),
        weightsUsed: ai.weights_used,
        warnings: ai.warnings ?? [],
        assumptions: {
            ...ai.assumptions,
            fares: "totalPrice uses the booking fare rules; ai.legs[].fare_egp is the AI estimate"
        },
        proposalExpiresAt: new Date(Date.now() + JOURNEY_PROPOSAL_MINUTES * MIN),
        options
    };
};

export const aiHealth = async () => {
    try {
        const res = await fetch(`${AI_SERVICE_URL}/health`, { signal: AbortSignal.timeout(AI_SERVICE_TIMEOUT_MS) });
        return { url: AI_SERVICE_URL, reachable: res.ok, ...(await res.json().catch(() => ({}))) };
    } catch (error) {
        return { url: AI_SERVICE_URL, reachable: false, error: error.name === "TimeoutError" ? "timeout" : error.message };
    }
};
