import { adminLogin } from "./lib/admin-login.mjs";
import pg from "pg";
import { completeProfile } from "./test-profile.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const DB = process.env.db_uri ?? process.env.DB_URI;
if (!DB) { console.log("set db_uri to the same database the server uses"); process.exit(1); }

let pass = 0, total = 0;
const ok = (n, c, x) => { total++; if (c) pass++; else console.log("FAIL:", n, x !== undefined ? JSON.stringify(x).slice(0, 500) : ""); };
const api = async (m, p, b, t, raw) => {
    const r = await fetch(B + p, { method: m, headers: { "content-type": "application/json", ...(t && { authorization: "Bearer " + t }) }, body: b && JSON.stringify(b) });
    if (raw) return { s: r.status, type: r.headers.get("content-type"), buf: Buffer.from(await r.arrayBuffer()) };
    const j = await r.json().catch(() => null);
    return { s: r.status, d: j?.data, j };
};
const db = new pg.Client({ connectionString: DB });
await db.connect();

const make = async (n) => {
    const email = `${n}${Date.now()}${Math.floor(Math.random() * 1e4)}@qr.com`;
    await api("POST", "/auth/signup", { email, password: "Pass12345", username: `User${n} Qr`, phone: "01000000000" });
    const token = (await api("POST", "/auth/login", { email, password: "Pass12345" })).d.access_token;
    await completeProfile(B, token);
    return { email, token };
};
const a = await make("a"), b = await make("b"), adm = await make("adm");
await db.query("UPDATE users SET role = 1 WHERE email = $1", [adm.email]);
// الأدمن بيدخل من admin-api بالباسورد + كود الموبايل (TOTP)
adm.token = (await adminLogin(adm.email, "Pass12345")).access_token;

const stations = (await api("GET", "/booking/stations?limit=200", null, a.token)).d;
const lineName = (s) => `${s}.mode || ' - ' || ${s}.line || CASE WHEN ${s}.branch <> '' THEN ' - ' || ${s}.branch ELSE '' END`;
const routeRow = (await db.query(`
    SELECT s1.catalog_id f, s2.catalog_id t
    FROM routes r
    JOIN trips tr ON tr.route_id = r.id AND tr.start_time > $1
    JOIN vehicles v ON v.id = tr.vehicle_id AND v.status = 'active'
    JOIN transit_station_catalog s1 ON r.name_en = ${lineName("s1")}
    JOIN transit_station_catalog s2 ON r.name_en = ${lineName("s2")} AND s2.seq > s1.seq
    JOIN route_stations rs1 ON rs1.route_id = r.id AND rs1.stop_sequence = s1.seq
    JOIN route_stations rs2 ON rs2.route_id = r.id AND rs2.stop_sequence = s2.seq
    GROUP BY r.id, s1.catalog_id, s2.catalog_id
    HAVING COUNT(DISTINCT tr.id) >= 6
    LIMIT 1`, [new Date(Date.now() + 30 * 60000)])).rows[0];
if (!routeRow) {
    console.log("مفيش خط عليه 6 رحلات جاية. شغّل الأول: node scripts/generate-trips.mjs");
    process.exit(1);
}
ok("test data has a route with future trips", !!routeRow);
const trips = (await api("GET", `/booking/trips?from=${routeRow.f}&to=${routeRow.t}&limit=50`, null, a.token)).d;
const list = trips.trips ?? trips;
ok("at least 6 future trips on the route", list.length >= 6, list.length);

const m = await api("POST", "/payment/methods", { token: "tok_visa" }, a.token);
await api("POST", "/payment/wallet/topup", { amount: 4000, paymentMethodId: m.d.id }, a.token);

const bookAndPay = async (tripId, token = a.token) => {
    const bk = await api("POST", "/booking", { segments: [{ tripId }] }, token);
    if (!bk.d) { console.log("booking failed:", tripId, bk.s, JSON.stringify(bk.j)); process.exit(1); }
    const pay = await api("POST", `/payment/bookings/${bk.d.id}/pay`, { source: "wallet" }, token);
    return { booking: pay.d?.booking, ticket: pay.d?.booking?.segments?.[0]?.ticket, bk, pay };
};
const shift = (tripId, minutes) => db.query(`UPDATE trips SET start_time = $2 WHERE id = $1`, [tripId, new Date(Date.now() + minutes * 60000)]);

const t = list.slice(0, 6).map((x) => x.tripId);
const [tOk, tEarly, tLate, tCancel, tPreview, tOther] = t;
for (const id of t) await shift(id, 180);
const paid = {};
for (const [k, id] of Object.entries({ ok: tOk, early: tEarly, late: tLate, cancel: tCancel, preview: tPreview })) {
    paid[k] = await bookAndPay(id);
    ok(`paid booking for "${k}" has a ticket`, paid[k].pay.s === 200 && paid[k].ticket?.id, paid[k].pay.j);
}

const tk = paid.ok.ticket;
ok("my tickets lists the ticket", (await api("GET", "/ticket", null, a.token)).d.tickets.some((x) => x.id === tk.id));
ok("other user does not see it in list", (await api("GET", "/ticket", null, b.token)).d.tickets.length === 0);
ok("get ticket by id", (await api("GET", `/ticket/${tk.id}`, null, a.token)).d.ticketNumber === tk.ticketNumber);
ok("other user get ticket -> 404", (await api("GET", `/ticket/${tk.id}`, null, b.token)).s === 404);
ok("bad id -> 400", (await api("GET", "/ticket/not-a-uuid", null, a.token)).s === 400);
ok("no token -> 401", (await api("GET", `/ticket/${tk.id}/qr`)).s === 401);

const qr = await api("GET", `/ticket/${tk.id}/qr`, null, a.token);
ok("qr json: payload + png data url", qr.s === 200 && /^ITS1\.[0-9a-f-]{36}\.[0-9a-f]{16}\.[A-Za-z0-9_-]{43}$/.test(qr.d.payload) && qr.d.image.startsWith("data:image/png;base64,"), qr.j);
const qr2 = await api("GET", `/ticket/${tk.id}/qr`, null, a.token);
ok("qr payload is stable between calls", qr2.d.payload === qr.d.payload);
const png = await api("GET", `/ticket/${tk.id}/qr?format=png`, null, a.token, true);
ok("qr png: image/png with PNG signature", png.s === 200 && png.type === "image/png" && png.buf.subarray(1, 4).toString() === "PNG", png.type);
ok("qr bad format -> 400", (await api("GET", `/ticket/${tk.id}/qr?format=gif`, null, a.token)).s === 400);
ok("other user cannot get qr -> 404", (await api("GET", `/ticket/${tk.id}/qr`, null, b.token)).s === 404);
const parallel = await Promise.all([1, 2, 3, 4].map(() => api("GET", `/ticket/${paid.late.ticket.id}/qr`, null, a.token)));
ok("concurrent first-time qr requests all succeed with one payload", parallel.every((r) => r.s === 200) && new Set(parallel.map((r) => r.d.payload)).size === 1, parallel.map((r) => r.s));

const payload = qr.d.payload;
ok("scan: normal user -> 403", (await api("POST", "/ticket/scan", { gate: "entry", payload }, a.token)).s === 403);
ok("scan: no token -> 401", (await api("POST", "/ticket/scan", { gate: "entry", payload })).s === 401);
ok("scan: missing payload -> 400", (await api("POST", "/ticket/scan", {}, adm.token)).s === 400);
ok("scan: garbage -> 400", (await api("POST", "/ticket/scan", { gate: "entry", payload: "hello" }, adm.token)).s === 400);
const forged = payload.slice(0, -2) + (payload.endsWith("AA") ? "BB" : "AA");
ok("scan: tampered signature -> 400", (await api("POST", "/ticket/scan", { gate: "entry", payload: forged }, adm.token)).s === 400);
const fakeId = payload.replace(tk.id, "11111111-1111-4111-8111-111111111111");
ok("scan: swapped ticket id -> 400", (await api("POST", "/ticket/scan", { gate: "entry", payload: fakeId }, adm.token)).s === 400);
ok("scan: bad consume type -> 400", (await api("POST", "/ticket/scan", { gate: "entry", payload, consume: "yes" }, adm.token)).s === 400);

ok("scan: trip too far in future -> 409 too early", (await api("POST", "/ticket/scan", { gate: "entry", payload }, adm.token)).s === 409);
await shift(tOk, 30);
const wrong = await api("POST", "/ticket/scan", { gate: "entry", payload, tripId: tEarly }, adm.token);
ok("scan: wrong trip -> 409", wrong.s === 409 && /different trip/.test(wrong.j?.error_message ?? JSON.stringify(wrong.j)), wrong.j);

const preview = await api("POST", "/ticket/scan", { gate: "entry", payload, consume: false }, adm.token);
ok("verify only: valid, not consumed", preview.s === 200 && preview.d.valid && preview.d.consumed === false && preview.d.ticket.status === "issued", preview.j);
ok("verify only leaves ticket issued", (await api("GET", `/ticket/${tk.id}`, null, a.token)).d.status === "issued");

const first = await api("POST", "/ticket/scan", { gate: "entry", payload, tripId: tOk }, adm.token);
ok("entry: valid ticket enters (status entered, enteredAt set)", first.s === 200 && first.d.valid && first.d.consumed && first.d.gate === "entry" && first.d.ticket.status === "entered" && first.d.ticket.enteredAt && first.d.ticket.seatNumber > 0, first.j);
const second = await api("POST", "/ticket/scan", { gate: "entry", payload }, adm.token);
ok("entry again -> 409 already entered", second.s === 409 && JSON.stringify(second.j).includes("already scanned at entry"), second.j);
ok("ticket is now entered", (await api("GET", `/ticket/${tk.id}`, null, a.token)).d.status === "entered");
ok("entered ticket still has its qr (needed for exit)", (await api("GET", `/ticket/${tk.id}/qr`, null, a.token)).d.payload === payload);

const exitScan = (p, extra = {}) => api("POST", "/ticket/scan", { payload: p, gate: "exit", ...extra }, adm.token);
ok("exit: ticket never entered -> 409 not entered", (await exitScan((await api("GET", `/ticket/${paid.late.ticket.id}/qr`, null, a.token)).d.payload)).s === 409);
const exitPreview = await exitScan(payload, { consume: false });
ok("exit verify only: valid and still entered", exitPreview.s === 200 && exitPreview.d.consumed === false && exitPreview.d.ticket.status === "entered", exitPreview.j);
const exited = await exitScan(payload, { tripId: tOk });
ok("exit: ticket becomes used, ride minutes reported", exited.s === 200 && exited.d.gate === "exit" && exited.d.ticket.status === "used" && exited.d.ticket.exitedAt && exited.d.rideMinutes >= 0, exited.j);
const reuse = await exitScan(payload);
ok("after exit: exit again -> 409 already used", reuse.s === 409 && JSON.stringify(reuse.j).includes("already used"), reuse.j);
ok("after exit: entry again -> 409 already used", (await api("POST", "/ticket/scan", { payload, gate: "entry" }, adm.token)).s === 409);
ok("after exit: ticket has no qr -> 409", (await api("GET", `/ticket/${tk.id}/qr`, null, a.token)).s === 409);
ok("after exit: ticket shows enteredAt and exitedAt", await (async () => { const t2 = (await api("GET", `/ticket/${tk.id}`, null, a.token)).d; return t2.status === "used" && t2.enteredAt && t2.exitedAt; })());

const pq = (await api("GET", `/ticket/${paid.preview.ticket.id}/qr`, null, a.token)).d.payload;
await shift(tPreview, -20);
const race = await Promise.all([1, 2, 3, 4, 5].map(() => api("POST", "/ticket/scan", { gate: "entry", payload: pq }, adm.token)));
ok("5 simultaneous entry scans: exactly one succeeds", race.filter((r) => r.s === 200).length === 1 && race.filter((r) => r.s === 409).length === 4, race.map((r) => r.s));

await db.query(`UPDATE ticket_qr_codes SET "enteredAt" = now() - interval '5 hours' WHERE "ticketId" = $1`, [paid.preview.ticket.id]);
const longRide = await exitScan(pq);
ok("exit after max ride time -> 409, ticket expired", longRide.s === 409 && JSON.stringify(longRide.j).includes("Ride time exceeded"), longRide.j);
ok("ticket is marked expired and stays expired", (await api("GET", `/ticket/${paid.preview.ticket.id}`, null, a.token)).d.status === "expired" && (await exitScan(pq)).s === 409);
ok("expired ticket has no qr -> 409", (await api("GET", `/ticket/${paid.preview.ticket.id}/qr`, null, a.token)).s === 409);

const t6 = await bookAndPay(tOther);
const q6 = (await api("GET", `/ticket/${t6.ticket.id}/qr`, null, a.token)).d.payload;
await shift(tOther, 10);
ok("entry for race ticket", (await api("POST", "/ticket/scan", { payload: q6, gate: "entry" }, adm.token)).s === 200);
const exitRace = await Promise.all([1, 2, 3, 4, 5].map(() => exitScan(q6)));
ok("5 simultaneous exit scans: exactly one succeeds", exitRace.filter((r) => r.s === 200).length === 1 && exitRace.filter((r) => r.s === 409).length === 4, exitRace.map((r) => r.s));

const cq = (await api("GET", `/ticket/${paid.cancel.ticket.id}/qr`, null, a.token)).d.payload;
const cancelled = await api("PATCH", `/booking/${paid.cancel.booking.id}/cancel`, {}, a.token);
ok("cancel confirmed booking", cancelled.s === 200, cancelled.j);
const cs = await api("POST", "/ticket/scan", { gate: "entry", payload: cq }, adm.token);
ok("scan cancelled ticket -> 409", cs.s === 409, cs.j);
ok("cancelled ticket has no qr -> 409", (await api("GET", `/ticket/${paid.cancel.ticket.id}/qr`, null, a.token)).s === 409);

const lq = qr2 && parallel[0].d.payload;
await shift(tLate, -600);
const ls = await api("POST", "/ticket/scan", { gate: "entry", payload: lq }, adm.token);
ok("scan after window -> 409 expired", ls.s === 409 && JSON.stringify(ls.j).includes("window"), ls.j);

const logs = await api("GET", "/ticket/scans?limit=100", null, adm.token);
const reasons = new Set(logs.d.logs.map((l) => l.reason));
ok("scan log: accepted + rejected reasons recorded", ["entered", "exited", "verified", "already_entered", "already_used", "not_entered", "ride_too_long", "invalid_qr", "too_early", "wrong_trip", "not_valid", "expired"].every((r) => reasons.has(r)), [...reasons]);
ok("scan log: normal user -> 403", (await api("GET", "/ticket/scans", null, a.token)).s === 403);
ok("scan log: filter by result", (await api("GET", "/ticket/scans?result=accepted", null, adm.token)).d.logs.every((l) => l.result === "accepted"));

await db.end();
console.log(`\n${pass}/${total} qr checks passed`);
process.exit(pass === total ? 0 : 1);
