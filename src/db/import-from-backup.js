import pg from "pg";
import { Op } from "sequelize";
import { sequelize } from "./connection.db.js";
import { routemodel, stationmodel, tripmodel, vehiclemodel } from "./model/index.js";
import { TransportTypeEnum } from "../common/enum/index.js";
import { db_uri } from "../modules/config.js";

const BACKUP_DB_URI =
    process.env.BACKUP_DB_URI ??
    db_uri.replace(/\/[^/?]+(\?.*)?$/, (_m, query) => `/its_backup${query ?? ""}`);

const MODE_TO_TYPE = {
    metro: "metro",
    monorail: "monorail",
    brt: "brt",
    hsr: "hsr",
    lrt: "lrt",
    enr: "train",
};

const CAIRO_NETWORK_TYPES = new Set(["metro", "monorail", "lrt", "brt"]);

const MIN_FARE = { metro: 8, monorail: 22, lrt: 15, brt: 15, train: 30, hsr: 100, bus: 10 };
const PER_KM = { metro: 0.5, monorail: 1, lrt: 1, brt: 0.7, train: 0.6, hsr: 1.5, bus: 0.5 };
const CAPACITY = { metro: 40, monorail: 100, lrt: 80, brt: 60, train: 60, hsr: 200, bus: 30 };
const DAYS_AHEAD = 3;
const DEPARTURE_HOURS_UTC = [6, 10, 15];

const args = process.argv.slice(2);
const withTrips = !args.includes("--no-trips");
const statusArg = args.find((a) => a.startsWith("--status="));
const statusFilter = statusArg
    ? statusArg.slice("--status=".length).split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)
    : null;

const toCoord = (value, limit) => {
    if (value === null || value === undefined) return null;
    const n = Number(value);
    if (!Number.isFinite(n) || Math.abs(n) > limit) return null;
    return Number(n.toFixed(6));
};

const distanceKm = (a, b) => {
    if ([a.lat, a.lng, b.lat, b.lng].some((v) => v === null)) return null;
    const rad = (d) => (d * Math.PI) / 180;
    const dLat = rad(b.lat - a.lat);
    const dLng = rad(b.lng - a.lng);
    const h =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return Number((6371 * 2 * Math.asin(Math.sqrt(h))).toFixed(2));
};

const supported = new Set(Object.values(TransportTypeEnum));
const missingTypes = [...new Set(Object.values(MODE_TO_TYPE))].filter((t) => !supported.has(t));
if (missingTypes.length) {
    console.error(
        `الأنواع دي مش موجودة في TransportTypeEnum: ${missingTypes.join(", ")}\n` +
            `ضيف السطر ده في src/common/enum/booking.enum.js جوه TransportTypeEnum وشغّل السكربت تاني:\n` +
            `    LRT: "lrt",`
    );
    process.exit(1);
}

const backup = new pg.Client({ connectionString: BACKUP_DB_URI });
await backup.connect();

const catalogQuery = statusFilter
    ? {
          text: `SELECT mode, line, branch, seq, name_en, status, latitude, longitude
                 FROM transit_station_catalog
                 WHERE lower(status) = ANY($1)
                 ORDER BY mode, line, branch, seq`,
          values: [statusFilter],
      }
    : {
          text: `SELECT mode, line, branch, seq, name_en, status, latitude, longitude
                 FROM transit_station_catalog
                 ORDER BY mode, line, branch, seq`,
      };
const { rows } = await backup.query(catalogQuery);
await backup.end();

if (!rows.length) {
    console.error("مفيش محطات اتقرت من الباك أب (تأكد من اسم الداتا بيز ومن فلتر --status لو مستخدمه).");
    process.exit(1);
}

await sequelize.authenticate();
await sequelize.sync();

const stationInfo = new Map();
const groups = new Map();

for (const r of rows) {
    const type = MODE_TO_TYPE[String(r.mode).trim().toLowerCase()];
    if (!type) {
        console.warn(`نوع مواصلات مش معروف اتجاهله: ${r.mode}`);
        continue;
    }
    const name = String(r.name_en).trim().slice(0, 120);
    if (!name) continue;
    const key = name;
    const lat = toCoord(r.latitude, 90);
    const lng = toCoord(r.longitude, 180);

    const existing = stationInfo.get(key);
    if (!existing) {
        stationInfo.set(key, { key, name, cairo: CAIRO_NETWORK_TYPES.has(type), lat, lng, inst: null });
    } else {
        if (CAIRO_NETWORK_TYPES.has(type)) existing.cairo = true;
        if (existing.lat === null && lat !== null) {
            existing.lat = lat;
            existing.lng = lng;
        }
    }

    const gKey = `${r.mode}|${r.line}|${r.branch ?? ""}`;
    if (!groups.has(gKey)) {
        groups.set(gKey, { type, mode: r.mode, line: r.line, branch: r.branch ?? "", stops: [] });
    }
    groups.get(gKey).stops.push({ key, seq: r.seq });
}

for (const info of stationInfo.values()) {
    info.city = info.cairo ? "Cairo" : "Egypt";
    const [station] = await stationmodel.findOrCreate({
        where: { name: info.name, city: info.city },
        defaults: { latitude: info.lat, longitude: info.lng },
    });
    info.inst = station;
}

const groupList = [...groups.values()];
groupList.forEach((g, i) => {
    g.idx = i + 1;
    g.stops.sort((a, b) => a.seq - b.seq);
    g.firstSeq = g.stops[0].seq;
    g.lastSeq = g.stops[g.stops.length - 1].seq;
});

const routeDefs = new Map();

const addRoute = (fromKey, toKey, type, group, dir) => {
    const from = stationInfo.get(fromKey);
    const to = stationInfo.get(toKey);
    if (!from || !to || from.inst.id === to.inst.id) return;
    const k = `${from.inst.id}|${to.inst.id}|${type}`;
    if (!routeDefs.has(k)) routeDefs.set(k, { from, to, type, group, dir });
};

const addBothWays = (aKey, bKey, type, group) => {
    addRoute(aKey, bKey, type, group, "F");
    addRoute(bKey, aKey, type, group, "B");
};

for (const g of groupList) {
    for (let i = 0; i < g.stops.length - 1; i++) {
        addBothWays(g.stops[i].key, g.stops[i + 1].key, g.type, g);
    }
    if (g.stops.length > 2) {
        addBothWays(g.stops[0].key, g.stops[g.stops.length - 1].key, g.type, g);
    }
    if (g.firstSeq > 1) {
        const parent = groupList.find(
            (h) => h !== g && h.mode === g.mode && h.line === g.line && h.lastSeq === g.firstSeq - 1
        );
        if (parent) {
            addBothWays(parent.stops[parent.stops.length - 1].key, g.stops[0].key, g.type, g);
        }
    }
}

const routes = [];
for (const def of routeDefs.values()) {
    const [route] = await routemodel.findOrCreate({
        where: { startStationId: def.from.inst.id, endStationId: def.to.inst.id, transportType: def.type },
        defaults: { distanceKm: distanceKm(def.from, def.to) },
    });
    routes.push({ inst: route, def });
}

let createdTrips = 0;
let vehicleCount = 0;

if (withTrips) {
    const vehicleByNumber = new Map();
    const vehicleFor = async (def) => {
        const number = `${def.type.toUpperCase()}-${String(def.group.idx).padStart(2, "0")}-${def.dir}`;
        if (!vehicleByNumber.has(number)) {
            const [vehicle] = await vehiclemodel.findOrCreate({
                where: { number },
                defaults: { type: def.type, capacity: CAPACITY[def.type] },
            });
            vehicleByNumber.set(number, vehicle);
        }
        return vehicleByNumber.get(number);
    };

    const now = new Date();
    const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const existing = await tripmodel.findAll({
        where: { departureTime: { [Op.gte]: dayStart } },
        attributes: ["routeId", "vehicleId", "departureTime"],
        raw: true,
    });
    const existingKeys = new Set(
        existing.map((t) => `${t.routeId}|${t.vehicleId}|${new Date(t.departureTime).getTime()}`)
    );

    const newTrips = [];
    for (const { inst, def } of routes) {
        const vehicle = await vehicleFor(def);
        const km = inst.distanceKm;
        const price = Math.max(MIN_FARE[def.type], km ? Math.round(km * PER_KM[def.type]) : 0);

        for (let day = 0; day < DAYS_AHEAD; day++) {
            for (const hour of DEPARTURE_HOURS_UTC) {
                const departureTime = new Date(
                    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + day, hour)
                );
                if (departureTime <= now) continue;
                const k = `${inst.id}|${vehicle.id}|${departureTime.getTime()}`;
                if (existingKeys.has(k)) continue;
                newTrips.push({
                    vehicleId: vehicle.id,
                    routeId: inst.id,
                    departureTime,
                    pricePerSeat: price,
                });
            }
        }
    }

    for (let i = 0; i < newTrips.length; i += 1000) {
        await tripmodel.bulkCreate(newTrips.slice(i, i + 1000));
    }
    createdTrips = newTrips.length;
    vehicleCount = vehicleByNumber.size;
}

console.log(
    `Import done: ${stationInfo.size} stations, ${routes.length} routes` +
        (withTrips ? `, ${vehicleCount} vehicles, ${createdTrips} new trips` : " (no trips)")
);
await sequelize.close();
