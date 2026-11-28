import { randomUUID } from "node:crypto";
import { Op } from "sequelize";
import { sequelize } from "./connection.db.js";
import { routemodel, stationmodel, tripmodel, vehiclemodel } from "./model/index.js";
import { TransportTypeEnum } from "../common/enum/index.js";

const args = process.argv.slice(2);
const fixSchema = args.includes("--fix-schema");
const useAll = args.includes("--all");
const daysArg = args.find((a) => a.startsWith("--days="));
const DAYS_AHEAD = Math.min(Math.max(parseInt(daysArg?.slice("--days=".length), 10) || 3, 1), 14);
const DEPARTURE_HOURS_UTC = [6, 15];
const CHUNK = 1000;

const MODE_TO_TYPE = {
    metro: "metro",
    monorail: "monorail",
    brt: "brt",
    hsr: "hsr",
    lrt: "lrt",
    enr: "train",
};

const MIN_FARE = { metro: 8, monorail: 22, lrt: 15, brt: 15, train: 30, hsr: 100, bus: 10 };
const PER_KM = { metro: 0.5, monorail: 1, lrt: 1, brt: 0.7, train: 0.6, hsr: 1.5, bus: 0.5 };
const CAPACITY = { metro: 40, monorail: 100, lrt: 80, brt: 60, train: 60, hsr: 200, bus: 30 };

const distanceKm = (a, b) => {
    if ([a.latitude, a.longitude, b.latitude, b.longitude].some((v) => v === null || v === undefined)) return null;
    const rad = (d) => (d * Math.PI) / 180;
    const dLat = rad(b.latitude - a.latitude);
    const dLng = rad(b.longitude - a.longitude);
    const h =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
    return Number((6371 * 2 * Math.asin(Math.sqrt(h))).toFixed(2));
};

const fail = (message) => {
    console.error(message);
    process.exit(1);
};

await sequelize.authenticate();
await sequelize.sync();

const supported = new Set(Object.values(TransportTypeEnum));
const missingTypes = [...new Set(Object.values(MODE_TO_TYPE))].filter((t) => !supported.has(t));
if (missingTypes.length) {
    fail(
        `الأنواع دي مش موجودة في TransportTypeEnum: ${missingTypes.join(", ")}\n` +
            `ضيفها في src/common/enum/booking.enum.js (مثال: LRT: "lrt") وشغّل السكربت تاني.`
    );
}

if (routemodel.rawAttributes.startStationId.type.key !== "BIGINT") {
    fail(
        "route.model.js لسه بيعرّف startStationId / endStationId كـ UUID.\n" +
            "شغّل الأول:  node apply-fixes.js   وبعدها شغّل السكربت ده تاني."
    );
}

const [columnRows] = await sequelize.query(
    `SELECT data_type FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'routes' AND column_name = 'startStationId'`
);
const dataType = columnRows[0]?.data_type;

if (dataType === "uuid") {
    if (!fixSchema) {
        fail(
            "جدول routes في الداتا بيز لسه أعمدة المحطات فيه UUID ومربوطة بجدول stations القديم.\n" +
                "شغّل السكربت بالفلاج ده أول مرة بس (لازم الجدول يكون فاضي):\n" +
                "    node src/db/seed-demo.js --fix-schema"
        );
    }
    const [[{ count }]] = await sequelize.query(`SELECT count(*)::int AS count FROM routes`);
    if (count > 0) {
        fail(`جدول routes فيه ${count} صف، فمش هعدّل عمودين فيه. فضّيه الأول أو قولي.`);
    }
    const [fkRows] = await sequelize.query(
        `SELECT DISTINCT c.conname
         FROM pg_constraint c
         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
         WHERE c.conrelid = 'routes'::regclass AND c.contype = 'f'
           AND a.attname IN ('startStationId', 'endStationId')`
    );
    await sequelize.transaction(async (transaction) => {
        for (const { conname } of fkRows) {
            await sequelize.query(`ALTER TABLE routes DROP CONSTRAINT "${conname}"`, { transaction });
        }
        await sequelize.query(
            `ALTER TABLE routes ALTER COLUMN "startStationId" TYPE bigint USING NULL::bigint`,
            { transaction }
        );
        await sequelize.query(
            `ALTER TABLE routes ALTER COLUMN "endStationId" TYPE bigint USING NULL::bigint`,
            { transaction }
        );
    });
    console.log("اتغيّر جدول routes: startStationId / endStationId بقوا BIGINT ومن غير FK على stations القديم.");
} else if (dataType !== "bigint") {
    fail(`نوع عمود routes.startStationId في الداتا بيز غير متوقع: ${dataType}`);
}

const stations = await stationmodel.findAll({
    where: useAll ? {} : { status: "operating" },
    order: [["mode", "ASC"], ["line", "ASC"], ["branch", "ASC"], ["sequence", "ASC"]],
    raw: true,
});
if (!stations.length) fail("مفيش محطات في الكتالوج بالشروط دي (جرّب --all).");

const groups = [];
const groupByKey = new Map();
const skippedModes = new Set();
for (const s of stations) {
    if (s.sequence === null || s.sequence === undefined) continue;
    const type = MODE_TO_TYPE[String(s.mode).trim().toLowerCase()];
    if (!type) {
        skippedModes.add(s.mode);
        continue;
    }
    const key = `${s.mode}|${s.line}|${s.branch ?? ""}`;
    if (!groupByKey.has(key)) {
        const group = { type, mode: s.mode, line: s.line, branch: s.branch ?? "", stops: [] };
        groupByKey.set(key, group);
        groups.push(group);
    }
    groupByKey.get(key).stops.push(s);
}
for (const g of groups) {
    g.stops.sort((a, b) => a.sequence - b.sequence);
    g.firstSeq = g.stops[0].sequence;
    g.lastSeq = g.stops[g.stops.length - 1].sequence;
}
if (skippedModes.size) console.warn(`نوع مواصلات مش معروف اتجاهله: ${[...skippedModes].join(", ")}`);

const paths = [];
for (const g of groups) {
    const parent =
        g.firstSeq > 1
            ? groups.find((h) => h !== g && h.mode === g.mode && h.line === g.line && h.lastSeq === g.firstSeq - 1)
            : null;
    const stops = parent ? [...parent.stops, ...g.stops] : g.stops;
    if (stops.length > 1) paths.push({ type: g.type, stops });
}

const routeDefs = new Map();
paths.forEach((path, pathIndex) => {
    const add = (from, to, dir) => {
        if (String(from.id) === String(to.id)) return;
        const key = `${from.id}|${to.id}|${path.type}`;
        if (!routeDefs.has(key)) routeDefs.set(key, { from, to, type: path.type, pathIndex, dir });
    };
    for (let i = 0; i < path.stops.length; i++) {
        for (let j = i + 1; j < path.stops.length; j++) {
            add(path.stops[i], path.stops[j], "F");
            add(path.stops[j], path.stops[i], "B");
        }
    }
});

const existingRoutes = await routemodel.findAll({
    attributes: ["id", "startStationId", "endStationId", "transportType"],
    raw: true,
});
const routeIdByKey = new Map(
    existingRoutes.map((r) => [`${r.startStationId}|${r.endStationId}|${r.transportType}`, r.id])
);

const newRoutes = [];
for (const [key, def] of routeDefs) {
    if (routeIdByKey.has(key)) continue;
    const id = randomUUID();
    routeIdByKey.set(key, id);
    newRoutes.push({
        id,
        startStationId: def.from.id,
        endStationId: def.to.id,
        transportType: def.type,
        distanceKm: distanceKm(def.from, def.to),
    });
}
for (let i = 0; i < newRoutes.length; i += CHUNK) {
    await routemodel.bulkCreate(newRoutes.slice(i, i + CHUNK));
}
console.log(`routes: ${routeDefs.size} (${newRoutes.length} جديد)`);

const vehicleByNumber = new Map();
const vehicleFor = async (def) => {
    const number = `${def.type.toUpperCase()}-${String(def.pathIndex + 1).padStart(2, "0")}-${def.dir}`;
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
const existingTrips = await tripmodel.findAll({
    where: { departureTime: { [Op.gte]: dayStart } },
    attributes: ["routeId", "vehicleId", "departureTime"],
    raw: true,
});
const existingTripKeys = new Set(
    existingTrips.map((t) => `${t.routeId}|${t.vehicleId}|${new Date(t.departureTime).getTime()}`)
);

const newTrips = [];
for (const [key, def] of routeDefs) {
    const routeId = routeIdByKey.get(key);
    const vehicle = await vehicleFor(def);
    const km = distanceKm(def.from, def.to);
    const price = Math.max(MIN_FARE[def.type], km ? Math.round(km * PER_KM[def.type]) : 0);

    for (let day = 0; day < DAYS_AHEAD; day++) {
        for (const hour of DEPARTURE_HOURS_UTC) {
            const departureTime = new Date(
                Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + day, hour)
            );
            if (departureTime <= now) continue;
            if (existingTripKeys.has(`${routeId}|${vehicle.id}|${departureTime.getTime()}`)) continue;
            newTrips.push({ id: randomUUID(), vehicleId: vehicle.id, routeId, departureTime, pricePerSeat: price });
        }
    }
}
for (let i = 0; i < newTrips.length; i += CHUNK) {
    await tripmodel.bulkCreate(newTrips.slice(i, i + CHUNK));
}

console.log(
    `Seed done: ${paths.length} lines, ${routeDefs.size} routes, ${vehicleByNumber.size} vehicles, ${newTrips.length} new trips`
);
await sequelize.close();
