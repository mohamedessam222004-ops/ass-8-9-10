import { BadRequestExeption } from "../../common/exceptions/error.exceptions.js";
import { JOURNEY_NEAR_STATION_METERS, JOURNEY_WALK_SPEED_M_MIN, TRANSFER_BUFFER_MINUTES } from "../config.js";
import { haversine, searchPlaces } from "./network.js";

export const resolvePlace = (network, input, label) => {
    if (input === undefined || input === null || input === "") throw BadRequestExeption(`${label} is required`);

    if (typeof input === "object" && input.lat !== undefined && input.lng !== undefined) {
        const point = { lat: Number(input.lat), lng: Number(input.lng) };
        if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng) || Math.abs(point.lat) > 90 || Math.abs(point.lng) > 180) {
            throw BadRequestExeption(`${label} coordinates are invalid`);
        }
        const near = network.nodes
            .filter((s) => s.lat !== null)
            .map((s) => ({ station: s, meters: haversine(point, s) }))
            .filter((x) => x.meters <= JOURNEY_NEAR_STATION_METERS)
            .sort((a, b) => a.meters - b.meters)
            .slice(0, 4);
        if (!near.length) throw BadRequestExeption(`No station within ${JOURNEY_NEAR_STATION_METERS} m of ${label}`);
        return { label: `${point.lat.toFixed(4)},${point.lng.toFixed(4)}`, kind: "coordinates", candidates: near };
    }

    const id = typeof input === "object" ? (input.stationId ?? input.id) : input;
    if (Number.isInteger(Number(id)) && String(id).trim() !== "" && typeof id !== "boolean" && network.stations.has(Number(id))) {
        const st = network.stations.get(Number(id));
        if (!st.operating) throw BadRequestExeption(`${st.name} is not operating yet (${st.status})`);
        return { label: st.name, kind: "station", candidates: [{ station: st, meters: 0 }] };
    }

    const name = typeof input === "object" ? input.name : input;
    if (typeof name !== "string" || !name.trim()) throw BadRequestExeption(`${label} is not a valid station, name or location`);
    const matches = searchPlaces(network, name, { limit: 5 });
    if (!matches.length) throw BadRequestExeption(`No station matches "${name}"`);
    const operating = matches.find((m) => m.bookable);
    if (!operating) throw BadRequestExeption(`${matches[0].name} is not operating yet (${matches[0].status})`);
    return {
        label: operating.name,
        kind: "name",
        alternatives: matches.filter((m) => m !== operating).map((m) => m.name),
        candidates: operating.stationIds.map((sid) => ({ station: network.stations.get(sid), meters: 0 })).filter((c) => c.station.operating)
    };
};

class Heap {
    constructor() { this.a = []; }
    push(item) {
        const a = this.a;
        a.push(item);
        let i = a.length - 1;
        while (i > 0) {
            const p = (i - 1) >> 1;
            if (a[p].w <= a[i].w) break;
            [a[p], a[i]] = [a[i], a[p]];
            i = p;
        }
    }
    pop() {
        const a = this.a;
        const top = a[0];
        const last = a.pop();
        if (a.length) {
            a[0] = last;
            let i = 0;
            for (;;) {
                const l = 2 * i + 1, r = l + 1;
                let m = i;
                if (l < a.length && a[l].w < a[m].w) m = l;
                if (r < a.length && a[r].w < a[m].w) m = r;
                if (m === i) break;
                [a[m], a[i]] = [a[i], a[m]];
                i = m;
            }
        }
        return top;
    }
    get size() { return this.a.length; }
}

const WEIGHTS = {
    fastest: (c) => c.minutes + c.fare * 0.02,
    cheapest: (c) => c.fare * 100 + c.minutes,
    fewest_transfers: (c) => c.transfers * 1000 + c.minutes
};
export const OBJECTIVES = Object.keys(WEIGHTS);

const walkMin = (meters) => meters / JOURNEY_WALK_SPEED_M_MIN;

export const findPath = (network, origins, destinations, objective, { bannedGroups = new Set(), types = null } = {}) => {
    const weight = WEIGHTS[objective];
    const destIds = new Map(destinations.map((d) => [d.station.id, d.meters]));
    const allowed = (g) => !bannedGroups.has(g.key) && (!types || types.has(g.type));

    const best = new Map();
    const heap = new Heap();
    const stateKey = (id, boarded) => `${id}|${boarded ? 1 : 0}`;
    const start = (o) => {
        const c = { minutes: walkMin(o.meters), fare: 0, transfers: 0, km: 0 };
        const key = stateKey(o.station.id, false);
        heap.push({ w: weight(c), c, st: o.station, boarded: false, prev: null, key, via: { walk: o.meters } });
    };
    origins.filter((o) => allowed(o.station.group)).forEach(start);

    while (heap.size) {
        const cur = heap.pop();
        if (best.has(cur.key)) continue;
        best.set(cur.key, cur);

        if (cur.boarded && destIds.has(cur.st.id)) {
            const steps = [];
            for (let n = cur; n; n = n.prev) steps.unshift(n);
            return { steps, cost: cur.c, endWalkMeters: destIds.get(cur.st.id) };
        }

        const g = cur.st.group;
        for (const dir of [-1, 1]) {
            const next = g.stations[cur.st.index + dir];
            if (!next) continue;
            const e = dir === 1 ? cur.st.index : cur.st.index - 1;
            const c = {
                minutes: cur.c.minutes + g.edgeMin[e] + (cur.boarded ? 0 : 3),
                fare: cur.c.fare + (cur.boarded ? 0 : g.fare),
                transfers: cur.c.transfers,
                km: cur.c.km + g.edgeKm[e]
            };
            const key = stateKey(next.id, true);
            if (!best.has(key)) heap.push({ w: weight(c), c, st: next, boarded: true, prev: cur, key, via: { ride: true } });
        }

        // changing lines: after a ride (a real transfer), or at the very start before boarding (walk to another
        // line's station at the same place, e.g. Helwan metro -> Helwan high-speed rail). Without the start case the
        // search rode one stop out and back to count as "boarded" first: a Helwan -> Helwan leg whose price did not
        // match at booking time ("the price changed").
        const atStart = !cur.boarded && !cur.prev;
        if (cur.boarded || atStart) {
            for (const t of network.transfers.get(cur.st.id) ?? []) {
                if (!allowed(t.to.group)) continue;
                const c = {
                    minutes: cur.c.minutes + walkMin(t.meters) + (atStart ? 0 : TRANSFER_BUFFER_MINUTES),
                    fare: cur.c.fare,
                    transfers: cur.c.transfers + (atStart ? 0 : 1),
                    km: cur.c.km
                };
                const key = stateKey(t.to.id, false);
                if (!best.has(key)) heap.push({ w: weight(c), c, st: t.to, boarded: false, prev: cur, key, via: { walk: t.meters } });
            }
        }
    }
    return null;
};

export const toLegs = (steps) => {
    const legs = [];
    let leg = null;
    for (let i = 1; i < steps.length; i++) {
        const s = steps[i];
        const p = steps[i - 1];
        if (s.via.ride) {
            if (!leg || leg.group !== s.st.group || p.st.id !== leg.alight.id) {
                leg = { group: s.st.group, board: p.st, alight: s.st, stops: 0, km: 0, minutes: 0, walkBefore: s.prev.via.walk ?? 0 };
                legs.push(leg);
            }
            leg.alight = s.st;
            leg.stops += 1;
            const e = Math.min(p.st.index, s.st.index);
            leg.km += s.st.group.edgeKm[e];
            leg.minutes += s.st.group.edgeMin[e];
        } else {
            leg = null;
        }
    }
    // a ride that comes back to where it started is never a real leg (and cannot be priced or booked)
    if (legs.some((l) => l.board.id === l.alight.id)) return [];
    return legs;
};
