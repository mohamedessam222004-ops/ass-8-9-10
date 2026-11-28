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
    let walk = 0;
    let leadMinutes = 0;
    for (const l of aiRoute.legs) {
        if (l.kind !== "ride") {
            if (!legs.length) leadMinutes += Number(l.minutes) || 0;
            if (l.kind === "walk" || l.kind === "transfer") walk += (Number(l.distance_km) || 0) * 1000;
            continue;
        }
        const { board, alight } = resolveRide(network, l);
        if (!board || !alight) return { reason: `Station "${!board ? l.from : l.to}" is not linked to the booking catalog` };
        if (!board.group || !alight.group || !board.operating || !alight.operating) return { reason: `${!board.operating ? board.name : alight.name} is not open for booking (${!board.operating ? board.status : alight.status})` };
        if (board.group !== alight.group) return { reason: `${l.route} spans more than one bookable line` };
        const prev = legs[legs.length - 1];
        if (prev && prev.group === board.group && prev.alight === board && !walk) {
            if (alight === prev.board) { legs.pop(); continue; }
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
        walk = 0;
    }
    if (!legs.length) return { reason: "No vehicle legs in this route" };
    if (legs.length > MAX_LEGS) return { reason: `More than ${MAX_LEGS} legs cannot be booked in one journey` };
    return { legs, leadMinutes };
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

    const ai = await callAi("/recommend", {
        origin: toAiPlace(body.from, "from"),
        destination: toAiPlace(body.to, "to"),
        departure_time: new Date(departAt - new Date(departAt).getTimezoneOffset() * MIN).toISOString().slice(0, 19),
        preferences,
        max_candidates: body.maxOptions ?? 6,
        user_id: user.id
    });

    const network = await loadNetwork();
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
        if (!mapped.legs) return { bookable: false, note: mapped.reason, ai: aiInfo };

        for (const leg of mapped.legs) {
            leg.route = routeForLeg(network, leg);
            leg.price = fareForLeg(network, leg, leg.route);
        }
        const { key, ...option } = describe(schedule(mapped.legs, departAt + mapped.leadMinutes * MIN));
        const accessFare = round2(r.legs.filter((l) => l.kind === "access").reduce((s, l) => s + (Number(l.fare_egp) || 0), 0));
        if (option.bookable) option.proposalToken = signProposal(user, option);
        return { ...option, labels: aiInfo.badges, accessFareEstimate: accessFare || undefined, ai: aiInfo };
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
