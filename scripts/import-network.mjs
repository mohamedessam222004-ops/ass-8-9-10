import { readFileSync } from "node:fs";
import pg from "pg";
import { sequelize } from "../src/db/connection.db.js";
import { routemodel, stationmodel, tripmodel, vehiclemodel } from "../src/db/model/index.js";
import { db_uri } from "../src/modules/config.js";
import { TransportTypeEnum } from "../src/common/enum/index.js";

const { METRO, TRAIN, HSR, MONORAIL, BRT, LRT } = TransportTypeEnum;

const SOURCE_DB_URI = process.env.SOURCE_DB_URI;
const DAYS = parseInt(process.env.IMPORT_DAYS ?? "3");
const DEPARTURE_HOURS_UTC = [6, 10, 15];

if (SOURCE_DB_URI && SOURCE_DB_URI === db_uri) throw new Error("SOURCE_DB_URI لازم يكون غير db_uri (المصدر its_db والهدف its_app)");

const TYPE_MAP = { metro: METRO, monorail: MONORAIL, brt: BRT, lrt: LRT, hsr: HSR, enr: TRAIN };
const TYPE_LABEL = { [METRO]: "Metro", [MONORAIL]: "Monorail", [BRT]: "BRT", [LRT]: "LRT", [HSR]: "High Speed Rail", [TRAIN]: "Egyptian National Railways" };
const CAPACITY = { [METRO]: 100, [MONORAIL]: 100, [BRT]: 60, [LRT]: 150, [HSR]: 200, [TRAIN]: 150 };

const priceFor = (type, stops, km) => {
    switch (type) {
        case METRO: return stops <= 9 ? 8 : stops <= 16 ? 10 : stops <= 23 ? 15 : 20;
        case MONORAIL: return 22;
        case BRT: return stops <= 4 ? 5 : stops <= 9 ? 10 : 15;
        case LRT: return Math.max(8, Math.round(8 + 0.35 * km));
        case HSR: return Math.max(30, Math.round(20 + 0.65 * km));
        default: return Math.max(10, Math.round(10 + 0.5 * km));
    }
};

const decodePoint = (hex) => {
    try {
        const buf = Buffer.from(hex, "hex");
        const le = buf[0] === 1;
        const type = le ? buf.readUInt32LE(1) : buf.readUInt32BE(1);
        const offset = type & 0x20000000 ? 9 : 5;
        const x = le ? buf.readDoubleLE(offset) : buf.readDoubleBE(offset);
        const y = le ? buf.readDoubleLE(offset + 8) : buf.readDoubleBE(offset + 8);
        return { longitude: x, latitude: y };
    } catch {
        return { longitude: null, latitude: null };
    }
};

const haversineKm = (a, b) => {
    if (a.latitude == null || b.latitude == null) return 0;
    const rad = (d) => (d * Math.PI) / 180;
    const h =
        Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 +
        Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h)) * 1.15;
};

let srcStations, srcRoutes, srcStops;
if (SOURCE_DB_URI) {
    const source = new pg.Client({ connectionString: SOURCE_DB_URI });
    await source.connect();
    await source.query("SET default_transaction_read_only = on");
    const q = async (text) => (await source.query(text)).rows;
    srcStations = await q(`SELECT id, name_en, transport_type, geom::text AS geom FROM stations ORDER BY id`);
    srcRoutes = await q(`SELECT id, name_en, transport_type FROM routes ORDER BY id`);
    srcStops = await q(`SELECT route_id, station_id, stop_sequence, COALESCE(branch_code,'') AS branch FROM route_stations ORDER BY route_id, branch_code, stop_sequence`);
    await source.end();
} else {
    const file = new URL("./network-data.json", import.meta.url);
    const data = JSON.parse(readFileSync(file, "utf8"));
    ({ stations: srcStations, routes: srcRoutes, route_stations: srcStops } = data);
}
console.log(`المصدر: ${srcStations.length} محطة، ${srcRoutes.length} خط، ${srcStops.length} وقفة`);

await sequelize.authenticate();
await sequelize.sync();

const stationById = new Map();
const usedKeys = new Set();
let newStations = 0;
for (const row of srcStations) {
    const type = TYPE_MAP[row.transport_type];
    if (!type) continue;

    const city = TYPE_LABEL[type];
    let name = row.name_en.trim().slice(0, 120);
    if (usedKeys.has(`${name}|${city}`)) name = `${name} (#${row.id})`.slice(0, 120);
    usedKeys.add(`${name}|${city}`);

    const coords = decodePoint(row.geom);
    const [station, created] = await stationmodel.findOrCreate({ where: { name, city }, defaults: coords });
    if (created) newStations++;
    stationById.set(row.id, { ...coords, id: station.id, type });
}

const routeInfo = new Map(srcRoutes.map((r) => [r.id, r]));
const groups = new Map();
for (const stop of srcStops) {
    const key = `${stop.route_id}|${stop.branch}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(stop);
}

const existingRoutes = await routemodel.findAll({ attributes: ["id", "startStationId", "endStationId", "transportType"] });
const routeKey = (s, e, t) => `${s}|${e}|${t}`;
const routeIds = new Map(existingRoutes.map((r) => [routeKey(r.startStationId, r.endStationId, r.transportType), r.id]));

const vehicles = new Map();
const getVehicle = async (type, number) => {
    if (!vehicles.has(number)) {
        const [v] = await vehiclemodel.findOrCreate({ where: { number }, defaults: { type, capacity: CAPACITY[type] } });
        vehicles.set(number, v);
    }
    return vehicles.get(number);
};

const plans = [];
let newRoutes = 0;
for (const [key, stops] of groups) {
    const info = routeInfo.get(stops[0].route_id);
    const type = TYPE_MAP[info?.transport_type];
    if (!type) continue;

    const pts = stops.map((s) => stationById.get(s.station_id)).filter(Boolean);
    if (pts.length < 2) continue;

    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + haversineKm(pts[i - 1], pts[i]));

    const [routeId, branch] = key.split("|");
    const tag = `${type.toUpperCase()}-L${routeId}${branch ? "-" + branch : ""}`.slice(0, 34);
    const fwd = await getVehicle(type, `${tag}-F`);
    const rev = await getVehicle(type, `${tag}-R`);

    for (let i = 0; i < pts.length; i++) {
        for (let j = 0; j < pts.length; j++) {
            if (i === j || pts[i].id === pts[j].id) continue;
            const k = routeKey(pts[i].id, pts[j].id, type);
            const km = Math.abs(cum[j] - cum[i]);
            let id = routeIds.get(k);
            if (!id) {
                const route = await routemodel.create({ startStationId: pts[i].id, endStationId: pts[j].id, transportType: type, distanceKm: Math.round(km * 100) / 100 });
                id = route.id;
                routeIds.set(k, id);
                newRoutes++;
                plans.push({ routeId: id, vehicleId: (i < j ? fwd : rev).id, price: priceFor(type, Math.abs(j - i), km) });
            }
        }
    }
}

const typesWithLines = new Set([...groups.values()].map((stops) => TYPE_MAP[routeInfo.get(stops[0].route_id)?.transport_type]));
for (const type of new Set([...stationById.values()].map((p) => p.type))) {
    if (typesWithLines.has(type)) continue;

    const pts = [...stationById.values()].filter((p) => p.type === type && p.latitude != null);
    const fwd = await getVehicle(type, `${type.toUpperCase()}-ALL-F`);
    const rev = await getVehicle(type, `${type.toUpperCase()}-ALL-R`);
    console.log(`تنبيه: ${TYPE_LABEL[type]} من غير ترتيب وقفات في its_db، اتعملت خطوط تجريبية بين كل ${pts.length} محطة.`);

    for (let i = 0; i < pts.length; i++) {
        for (let j = 0; j < pts.length; j++) {
            if (i === j) continue;
            const k = routeKey(pts[i].id, pts[j].id, type);
            if (routeIds.has(k)) continue;
            const km = haversineKm(pts[i], pts[j]);
            const route = await routemodel.create({ startStationId: pts[i].id, endStationId: pts[j].id, transportType: type, distanceKm: Math.round(km * 100) / 100 });
            routeIds.set(k, route.id);
            newRoutes++;
            plans.push({ routeId: route.id, vehicleId: (i < j ? fwd : rev).id, price: priceFor(type, Math.ceil(km / 1.5), km) });
        }
    }
}

const now = new Date();
const trips = [];
for (const plan of plans) {
    for (let day = 0; day < DAYS; day++) {
        for (const hour of DEPARTURE_HOURS_UTC) {
            const departureTime = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + day, hour));
            if (departureTime <= now) continue;
            trips.push({ vehicleId: plan.vehicleId, routeId: plan.routeId, departureTime, pricePerSeat: plan.price });
        }
    }
}
for (let i = 0; i < trips.length; i += 2000) await tripmodel.bulkCreate(trips.slice(i, i + 2000));

console.log(`تم: ${newStations} محطة جديدة، ${newRoutes} خط (زوج محطات) جديد، ${trips.length} رحلة جديدة (${DAYS} أيام).`);
await sequelize.close();
