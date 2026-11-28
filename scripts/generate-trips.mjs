import pg from "pg";

const DAYS = parseInt(process.argv[2] ?? "3");
const DB = process.env.db_uri ?? process.env.DB_URI;
if (!DB) { console.log("set db_uri"); process.exit(1); }
const db = new pg.Client({ connectionString: DB });
await db.connect();

const CAPACITY = { metro: 300, monorail: 200, lrt: 250, brt: 120, hsr: 400, enr: 500 };
const DEFAULT_HEADWAY = { hsr: 60 };
const RIDE_MIN = { metro: 90, monorail: 70, lrt: 80, brt: 90, hsr: 180, enr: 180 };
const VEHICLES_PER_ROUTE = 6;

const cairoOffsetMin = (utc) => {
    const p = new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Cairo", timeZoneName: "shortOffset" }).formatToParts(utc).find((x) => x.type === "timeZoneName").value;
    const m = /GMT([+-]\d+)/.exec(p);
    return m ? parseInt(m[1]) * 60 : 120;
};
const cairoToUtc = (ymd, hh, mm) => {
    const guess = new Date(Date.UTC(ymd[0], ymd[1] - 1, ymd[2], hh, mm));
    return new Date(guess.getTime() - cairoOffsetMin(guess) * 60000);
};
const cairoToday = () => {
    const f = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date()).split("-").map(Number);
    return f;
};
const addDays = (ymd, n) => { const d = new Date(Date.UTC(ymd[0], ymd[1] - 1, ymd[2] + n)); return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]; };
const hm = (t) => t.split(":").map(Number);

const hasSegments = (await db.query("SELECT to_regclass('public.booking_segments') AS t")).rows[0].t;
await db.query(
    `DELETE FROM trips t USING vehicles v
      WHERE t.vehicle_id = v.id AND v.plate_number LIKE 'GEN-%' AND t.start_time > now() - interval '2 hours'
        ${hasSegments ? `AND NOT EXISTS (SELECT 1 FROM booking_segments bs WHERE bs."tripId" = t.id)` : ""}`
);

const routes = (await db.query(
    `SELECT r.id, r.transport_type AS type FROM routes r
      WHERE r.transport_type IN ('metro','monorail','lrt','brt','hsr','enr') AND EXISTS (SELECT 1 FROM route_stations rs WHERE rs.route_id = r.id)
      ORDER BY r.id`
)).rows;
const schedules = (await db.query(`SELECT * FROM service_schedules WHERE service_status IN ('operational','limited','planned')`)).rows;
const departures = (await db.query(`SELECT * FROM train_departures WHERE route_id IS NOT NULL AND service_status = 'operational'`)).rows;

const vehiclesFor = async (route) => {
    const ids = [];
    for (let i = 0; i < VEHICLES_PER_ROUTE; i++) {
        const plate = `GEN-${route.type}-${route.id}-${i + 1}`;
        const found = await db.query("SELECT id FROM vehicles WHERE plate_number = $1", [plate]);
        if (found.rows[0]) { ids.push(found.rows[0].id); continue; }
        const x = await db.query(
            "INSERT INTO vehicles (plate_number, transport_type, capacity, status) VALUES ($1,$2,$3,'active') RETURNING id",
            [plate, route.type, CAPACITY[route.type]]
        );
        ids.push(x.rows[0].id);
    }
    return ids;
};

const today = cairoToday();
let inserted = 0;
for (const route of routes) {
    const vehicles = await vehiclesFor(route);
    const rows = [];
    let k = 0;
    const push = (start, end) => { rows.push([route.id, vehicles[k++ % vehicles.length], start, end]); };

    if (route.type === "enr") {
        for (const d of departures.filter((x) => x.route_id === route.id)) {
            for (let day = 0; day < DAYS; day++) {
                const [dh, dm] = hm(d.departure_time);
                const [ah, am] = hm(d.arrival_time);
                const start = cairoToDate(addDays(today, day), dh, dm);
                const end = cairoToDate(addDays(today, day + (d.arrival_next_day ? 1 : 0)), ah, am);
                push(start, end);
            }
        }
    } else {
        const sch = schedules.find((s) => s.transport_type === route.type && (s.route_id === null || s.route_id === route.id));
        if (!sch || !sch.first_departure) continue;
        const headway = sch.normal_headway_min && sch.normal_headway_max
            ? (Number(sch.normal_headway_min) + Number(sch.normal_headway_max)) / 2
            : DEFAULT_HEADWAY[route.type] ?? 15;
        const [fh, fm] = hm(sch.first_departure);
        const [lh, lm] = hm(sch.last_departure ?? "23:59");
        for (let day = 0; day < DAYS; day++) {
            const first = fh * 60 + fm;
            let last = lh * 60 + lm;
            if (last <= first) last += 24 * 60;
            for (let t = first; t <= last; t += headway) {
                const start = cairoToDate(addDays(today, day), Math.floor(t / 60), Math.round(t % 60));
                push(start, new Date(start.getTime() + RIDE_MIN[route.type] * 60000));
            }
        }
    }
    for (let i = 0; i < rows.length; i += 500) {
        const chunk = rows.slice(i, i + 500);
        const params = [];
        const values = chunk.map((r, j) => { params.push(...r); return `($${j * 4 + 1},$${j * 4 + 2},$${j * 4 + 3},$${j * 4 + 4})`; });
        await db.query(`INSERT INTO trips (route_id, vehicle_id, start_time, end_time) VALUES ${values.join(",")}`, params);
    }
    inserted += rows.length;
}
function cairoToDate(ymd, h, m) {
    const extraDays = Math.floor(h / 24);
    return cairoToUtc(addDays(ymd, extraDays), h % 24, m);
}
console.log(`generated ${inserted} trips for ${DAYS} day(s) on ${routes.length} routes`);
await db.end();
