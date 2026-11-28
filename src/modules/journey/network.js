import { sequelize } from "../../db/connection.db.js";
import { routemodel } from "../../db/model/index.js";
import { JOURNEY_BOOKABLE_STATUSES, TRANSFER_WALK_METERS } from "../config.js";

export const FARE_BY_TYPE = { metro: 8, monorail: 22, lrt: 15, brt: 15, train: 30, hsr: 100 };

const SPEED = { metro: 38, monorail: 42, lrt: 55, brt: 28, hsr: 190, enr: 75, train: 75 };
const DWELL = { metro: 0.5, monorail: 0.5, lrt: 0.7, brt: 0.8, hsr: 2, enr: 2, train: 2 };

const ROUTE_NAME_OVERRIDES = [
    [/^hsr\|.*\|blue_line$/, "HSR - Blue Line"],
    [/^hsr\|.*\|green_line$/, "HSR - Green Line"],
    [/^hsr\|.*\|qena_red_sea$/, "HSR - Qena Red Sea Line"],
    [/^lrt\|.*\|main$/, "LRT - Main Line"],
    [/^lrt\|.*\|north_10th_ramadan$/, "LRT - 10th Ramadan Branch"],
    [/^lrt\|.*\|south_new_capital$/, "LRT - New Capital Branch"],
    [/^enr\|.*\|main$/, "ENR - Main Network"]
];

const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9؀-ۿ]+/g, " ").trim();
export const typeOf = (mode) => String(mode).toLowerCase();

const haversine = (a, b) => {
    const R = 6371000;
    const rad = (d) => (d * Math.PI) / 180;
    const dLat = rad(b.lat - a.lat);
    const dLon = rad(b.lng - a.lng);
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
};
export { haversine };

const resolveRoute = (group, routes) => {
    const key = `${group.mode}|${group.line}|${group.branch}`.toLowerCase();
    const pattern = norm(`${group.mode} ${group.line}${group.branch ? ` ${group.branch}` : ""}`);
    let route = routes.find((r) => norm(r.nameEn) === pattern);
    if (!route) {
        const hit = ROUTE_NAME_OVERRIDES.find(([re]) => re.test(key));
        if (hit) route = routes.find((r) => norm(r.nameEn) === norm(hit[1]));
    }
    if (!route) route = routes.filter((r) => r.transportType === typeOf(group.mode)).sort((a, b) => a.id - b.id)[0];
    return route ?? null;
};

let cache = null;

export const loadNetwork = async ({ fresh = false } = {}) => {
    if (cache && !fresh && Date.now() - cache.at < 5 * 60000) return cache.value;

    const q = (sql) => sequelize.query(sql, { type: sequelize.QueryTypes.SELECT }).catch(() => []);
    const [rows, routes, routeStops, enrFareRows, fareRows] = await Promise.all([
        q(`SELECT c.catalog_id AS id, c.mode, c.line, c.branch, c.seq AS sequence, c.name_en AS name, c.name_ar AS "nameAr",
                  c.status, c.latitude, c.longitude, NULLIF(to_jsonb(c)->>'station_id','')::int AS "stationRef"
             FROM transit_station_catalog c`),
        routemodel.findAll({ raw: true }),
        q(`SELECT route_id AS "routeId", station_id AS "stationId" FROM route_stations`),
        q(`SELECT route_id AS "routeId", MIN(price_egp) AS price FROM fare_rules WHERE transport_type = 'enr' AND route_id IS NOT NULL GROUP BY route_id`),
        q(`SELECT transport_type AS "type", min_stations AS "minStations", max_stations AS "maxStations", price_egp AS price
             FROM fare_rules WHERE fare_basis = 'station_count' AND passenger_category = 'general'`)
    ]);
    const routeStationSets = new Map();
    for (const r of routeStops) {
        if (!routeStationSets.has(r.routeId)) routeStationSets.set(r.routeId, new Set());
        routeStationSets.get(r.routeId).add(Number(r.stationId));
    }
    const routeFares = new Map(enrFareRows.map((f) => [f.routeId, Number(f.price)]));
    const fareTiers = new Map();
    for (const f of fareRows) {
        if (!fareTiers.has(f.type)) fareTiers.set(f.type, []);
        fareTiers.get(f.type).push({ min: f.minStations ?? 1, max: f.maxStations ?? Infinity, price: Number(f.price) });
    }

    const stations = new Map();
    const groups = new Map();
    const branchesByLine = new Map();
    for (const r of rows) {
        const k = `${r.mode}|${r.line}`;
        if (!branchesByLine.has(k)) branchesByLine.set(k, new Set());
        branchesByLine.get(k).add(r.branch ?? "");
    }
    const mergeMain = (r) => {
        const b = branchesByLine.get(`${r.mode}|${r.line}`);
        return b.size === 2 && b.has("") && b.has("main");
    };
    for (const r of rows) {
        if (r.branch === "main" && mergeMain(r)) r.branch = "";
        const st = {
            id: Number(r.id),
            name: r.name,
            nameAr: r.nameAr,
            mode: r.mode,
            line: r.line,
            branch: r.branch ?? "",
            seq: r.sequence,
            stationRef: r.stationRef,
            status: r.status,
            lat: r.latitude === null ? null : Number(r.latitude),
            lng: r.longitude === null ? null : Number(r.longitude),
            operating: JOURNEY_BOOKABLE_STATUSES.has(String(r.status ?? "").toLowerCase()),
            opened: r.status === "operating"
        };
        stations.set(st.id, st);
        const key = `${st.mode}|${st.line}|${st.branch}`;
        if (!groups.has(key)) groups.set(key, { key, mode: st.mode, line: st.line, branch: st.branch, stations: [] });
        groups.get(key).stations.push(st);
    }

    for (const g of groups.values()) {
        g.type = typeOf(g.mode);
        g.stations = g.stations.filter((s) => s.operating).sort((a, b) => a.seq - b.seq);
        g.stations.forEach((s, i) => { s.group = g; s.index = i; });
        g.route = resolveRoute(g, routes);
        const base = Number(g.route?.baseFare);
        const tier = fareTiers.get(g.type)?.[0]?.price;
        g.fare = tier ?? (base > 0 ? base : FARE_BY_TYPE[g.route?.transportType ?? g.type] ?? 10);
        const lineName = g.line.toLowerCase().startsWith(String(g.mode).toLowerCase()) ? g.line : `${g.mode} - ${g.line}`;
        g.label = `${lineName}${g.branch ? ` (${g.branch})` : ""}`;
        g.edgeKm = [];
        g.edgeMin = [];
        for (let i = 0; i < g.stations.length - 1; i++) {
            const a = g.stations[i];
            const b = g.stations[i + 1];
            const km = a.lat !== null && b.lat !== null ? haversine(a, b) / 1000 : 1.2;
            g.edgeKm.push(km * 1.15);
            g.edgeMin.push(((km * 1.15) / (SPEED[g.type] ?? 40)) * 60 + (DWELL[g.type] ?? 1));
        }
        g.cumMin = [0];
        g.edgeMin.forEach((m, i) => g.cumMin.push(g.cumMin[i] + m));
    }

    const nodes = [...groups.values()].flatMap((g) => g.stations);
    const transfers = new Map(nodes.map((s) => [s.id, []]));
    for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
            const a = nodes[i];
            const b = nodes[j];
            if (a.group === b.group) continue;
            const sameName = norm(a.name) === norm(b.name);
            const meters = a.lat !== null && b.lat !== null ? haversine(a, b) : sameName ? 0 : Infinity;
            if (sameName || meters <= TRANSFER_WALK_METERS) {
                const m = sameName ? Math.min(meters, 150) : meters;
                transfers.get(a.id).push({ to: b, meters: m });
                transfers.get(b.id).push({ to: a, meters: m });
            }
        }
    }

    const value = { stations, groups, nodes, transfers, routes, routeStationSets, fareTiers, routeFares };
    cache = { at: Date.now(), value };
    return value;
};

export const clearNetworkCache = () => { cache = null; };

export const searchPlaces = (network, q, { limit = 10 } = {}) => {
    const needle = norm(q);
    if (!needle) return [];
    const scored = [];
    for (const s of network.stations.values()) {
        const en = norm(s.name);
        const ar = norm(s.nameAr);
        let score = 0;
        if (en === needle || ar === needle) score = 100;
        else if (en.startsWith(needle) || ar.startsWith(needle)) score = 80;
        else if (en.includes(needle) || ar.includes(needle)) score = 50;
        else if (needle.split(" ").every((w) => en.includes(w) || ar.includes(w))) score = 30;
        if (score) scored.push({ s, score: score + (s.operating ? 5 : 0) });
    }
    const seen = new Map();
    for (const { s, score } of scored.sort((a, b) => b.score - a.score)) {
        const key = norm(s.name);
        if (!seen.has(key)) seen.set(key, { name: s.name, nameAr: s.nameAr, lat: s.lat, lng: s.lng, status: s.status, bookable: s.operating, score, stationIds: [], lines: [] });
        const e = seen.get(key);
        e.stationIds.push(s.id);
        e.lines.push(s.group?.label ?? `${s.mode} - ${s.line}`);
    }
    return [...seen.values()].slice(0, limit).map(({ score, ...rest }) => rest);
};

export const routeForLeg = (network, leg) => {
    const a = leg.board.stationRef;
    const b = leg.alight.stationRef;
    const type = typeOf(leg.board.group.mode);
    if (a && b) {
        const candidates = network.routes
            .filter((r) => r.transportType === type && network.routeStationSets.get(r.id)?.has(a) && network.routeStationSets.get(r.id)?.has(b))
            .sort((x, y) => (x.id === leg.board.group.route?.id ? -1 : y.id === leg.board.group.route?.id ? 1 : x.id - y.id));
        if (candidates.length) return candidates[0];
    }
    return leg.board.group.route;
};

export const fareForLeg = (network, leg, route) => {
    const tiers = network.fareTiers.get(typeOf(leg.board.group.mode));
    if (tiers?.length) {
        const tier = tiers.find((t) => leg.stops >= t.min && leg.stops <= t.max) ?? tiers[tiers.length - 1];
        return tier.price;
    }
    if (route && network.routeFares.has(route.id)) return network.routeFares.get(route.id);
    const base = Number(route?.baseFare);
    return base > 0 ? base : FARE_BY_TYPE[route?.transportType ?? typeOf(leg.board.group.mode)] ?? 10;
};
