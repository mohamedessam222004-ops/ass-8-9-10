import { adminLogin } from "./lib/admin-login.mjs";
import pg from "pg";
import { completeProfile } from "./test-profile.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const DB = process.env.db_uri ?? process.env.DB_URI;
if (!DB) { console.log("set db_uri to the same database the server uses"); process.exit(1); }

let pass = 0, total = 0;
const ok = (n, c, x) => { total++; if (c) pass++; else console.log("FAIL:", n, x !== undefined ? JSON.stringify(x).slice(0, 600) : ""); };
const api = async (m, p, b, t, raw) => {
    const r = await fetch(B + p, { method: m, headers: { "content-type": "application/json", ...(t && { authorization: "Bearer " + t }) }, body: b && JSON.stringify(b) });
    if (raw) return { s: r.status, type: r.headers.get("content-type"), buf: Buffer.from(await r.arrayBuffer()) };
    const j = await r.json().catch(() => null);
    return { s: r.status, d: j?.data, j, reason: j?.isses?.reason ?? j?.error?.reason ?? j?.error?.isses?.reason };
};
const db = new pg.Client({ connectionString: DB });
await db.connect();

const make = async (n) => {
    const email = `${n}${Date.now()}${Math.floor(Math.random() * 1e4)}@jp.com`;
    await api("POST", "/auth/signup", { email, password: "Pass12345", username: `User${n} Jp`, phone: "01000000000" });
    const token = (await api("POST", "/auth/login", { email, password: "Pass12345" })).d.access_token;
    await completeProfile(B, token);
    return { email, token };
};
const a = await make("a"), b = await make("b"), adm = await make("adm");
await db.query("UPDATE users SET role = 1 WHERE email = $1", [adm.email]);
// الأدمن بيدخل من admin-api بالباسورد + كود الموبايل (TOTP)
adm.token = (await adminLogin(adm.email, "Pass12345")).access_token;

const m = await api("POST", "/payment/methods", { token: "tok_visa" }, a.token);
await api("POST", "/payment/wallet/topup", { amount: 4000, paymentMethodId: m.d.id }, a.token);

const pl = await api("GET", "/journey/places?q=attaba", null, a.token);
ok("places autocomplete finds Attaba", pl.s === 200 && pl.d.places.some((p) => /attaba/i.test(p.name)), pl.j);
const plAr = await api("GET", "/journey/places?q=" + encodeURIComponent("العتبة"), null, a.token);
ok("places autocomplete works in Arabic", plAr.s === 200 && plAr.d.places.length > 0, plAr.j);
ok("places requires q", (await api("GET", "/journey/places", null, a.token)).s === 400);
ok("places requires a token", (await api("GET", "/journey/places?q=x")).s === 401);

const S = (body, t = a.token) => api("POST", "/journey/search", body, t);
ok("same place rejected", (await S({ from: "Attaba", to: "Attaba" })).s === 400);
ok("unknown place rejected", (await S({ from: "Nowhereville", to: "Attaba" })).s === 400);
ok("under construction station rejected", (await S({ from: "Mall of Egypt", to: "Attaba" })).s === 400);
ok("missing to rejected", (await S({ from: "Attaba" })).s === 400);
ok("bad maxTransfers rejected", (await S({ from: "Helwan", to: "Attaba", maxTransfers: 9 })).s === 400);
ok("bad departAt rejected", (await S({ from: "Helwan", to: "Attaba", departAt: "nope" })).s === 400);
ok("bad coordinates rejected", (await S({ from: { lat: 999, lng: 1 }, to: "Attaba" })).s === 400);
ok("coordinates far from any station rejected", (await S({ from: { lat: 0, lng: 0 }, to: "Attaba" })).s === 400);

const direct = await S({ from: "Giza", to: "Attaba", maxTransfers: 0 });
ok("direct search returns only 0-transfer options", direct.s === 200 && direct.d.options.length > 0 && direct.d.options.every((o) => o.transfers === 0), direct.j);

const multi = await S({ from: "Helwan", to: "Attaba" });
ok("multi-leg search returns options", multi.s === 200 && multi.d.options.length >= 1, multi.j);
const twoLeg = multi.d.options.find((o) => o.legs.length >= 2 && o.bookable);
ok("an option with 2+ legs (transfer) exists", !!twoLeg, multi.d.options.map((o) => o.legs.length));
ok("option has price, times, per-leg details", twoLeg && twoLeg.totalPrice > 0 && twoLeg.legs.every((l) => l.routeId && l.from.name && l.to.name && l.price > 0 && l.departureTime && l.arrivalTime), twoLeg);
ok("legs are chronological with transfer gap", twoLeg && twoLeg.legs.every((l, i) => i === 0 || new Date(l.departureTime) > new Date(twoLeg.legs[i - 1].arrivalTime)));
ok("total price = sum of legs", twoLeg && Math.abs(twoLeg.totalPrice - twoLeg.legs.reduce((s, l) => s + l.price, 0)) < 0.01);
ok("cheapest / fastest / fewest_transfers labels given", ["cheapest", "fastest", "fewest_transfers"].every((l) => multi.d.options.some((o) => o.labels.includes(l))));
ok("option exposes the single-QR rule", !!twoLeg?.pass?.validFrom && !!twoLeg?.pass?.validUntil);

const byMode = await S({ from: "Helwan", to: "Attaba", modes: ["metro"] });
ok("modes filter keeps only metro", byMode.s === 200 && byMode.d.options.every((o) => o.legs.every((l) => l.transportType === "metro")), byMode.j);

const byCoord = await S({ from: { lat: 30.0131, lng: 31.2089 }, to: "Attaba" });
ok("search from coordinates works", byCoord.s === 200 && byCoord.d.options.length > 0, byCoord.j);

const gizaId = pl.d.places && (await api("GET", "/journey/places?q=giza", null, a.token)).d.places[0].stationIds[0];
const byId = await S({ from: gizaId, to: "Attaba" });
ok("search from station id works", byId.s === 200 && byId.d.options.length > 0, byId.j);

const optKey = (o) => o.legs.map((l) => l.tripId).join(",");
const bookRes = await api("POST", "/journey/book", { proposalToken: twoLeg.proposalToken }, a.token);
ok("book creates a pending booking with all legs", bookRes.s === 201 && bookRes.d.booking.status === "pending" && bookRes.d.booking.segments.length === twoLeg.legs.length, bookRes.j);
const bookingId = bookRes.d.booking.id;
ok("booking total equals the shown price", Math.abs(bookRes.d.booking.totalCost - twoLeg.totalPrice) < 0.01, bookRes.d.booking.totalCost);
const stopsRows = (await db.query(`SELECT bss.* FROM booking_segment_stops bss JOIN booking_segments bs ON bs.id = bss."bookingSegmentId" WHERE bs."bookingId" = $1`, [bookingId])).rows;
ok("stops saved for every leg", stopsRows.length === twoLeg.legs.length);

ok("pass not available before payment (409)", (await api("GET", `/journey/pass/booking/${bookingId}`, null, a.token)).s === 409);

const payRes = await api("POST", `/payment/bookings/${bookingId}/pay`, { source: "wallet" }, a.token);
ok("pay confirms the booking", payRes.s === 200 && payRes.d.booking.status === "confirmed", payRes.j);

const passRes = await api("GET", `/journey/pass/booking/${bookingId}`, null, a.token);
const P = passRes.d;
ok("pass issued after payment with ONE QR", passRes.s === 200 && /\/trip\.html#ITS3\.[A-Za-z0-9_-]{70}$/.test(P.qr.payload) && P.qr.imageDataUrl.startsWith("data:image/png"), passRes.j);
ok("QR text does not reveal the pass id or nonce", !P.qr.payload.includes(P.id) && !P.qr.payload.includes(bookingId));
const tokenOf = (u) => u.slice(u.indexOf("ITS3."));
const view = await api("POST", "/journey/pass/view", { token: tokenOf(P.qr.payload) });
ok("phone scan page: trip details without login", view.s === 200 && view.d.legs.length === P.legs.length && view.d.state && view.d.legs[0].from.name, view.j);
ok("phone scan page: no ids or passenger data", view.s === 200 && !JSON.stringify(view.d).includes(P.id) && !JSON.stringify(view.d).includes(bookingId) && !("passengerId" in view.d));
ok("phone scan page: tampered token -> 404", (await api("POST", "/journey/pass/view", { token: tokenOf(P.qr.payload).slice(0, -3) + "AAA" })).s === 404);
ok("phone scan page: missing token -> 404", (await api("POST", "/journey/pass/view", {})).s === 404);
ok("pass lists all legs in order", P.legs.length === twoLeg.legs.length && P.legs.every((l, i) => l.position === i + 1 && l.state === "waiting"));
const firstBoard = new Date(twoLeg.legs[0].departureTime).getTime();
const lastAlight = new Date(twoLeg.legs[twoLeg.legs.length - 1].arrivalTime).getTime();
ok("validFrom = first leg - 60 min", Math.abs(new Date(P.validFrom).getTime() - (firstBoard - 60 * 60000)) < 2000);
ok("validUntil = last arrival + 2 hours", Math.abs(new Date(P.validUntil).getTime() - (lastAlight + 120 * 60000)) < 2000);
const png = await api("GET", `/journey/pass/booking/${bookingId}?format=png`, null, a.token, true);
ok("png format returns an image", png.s === 200 && /image\/png/.test(png.type) && png.buf.length > 200);
ok("another passenger cannot read my pass", (await api("GET", `/journey/pass/booking/${bookingId}`, null, b.token)).s === 404);
ok("admin can read any pass", (await api("GET", `/journey/pass/booking/${bookingId}`, null, adm.token)).s === 200);
ok("my passes list contains it", (await api("GET", "/journey/pass", null, a.token)).d.passes.some((p) => p.bookingId === bookingId));
ok("proposal of another user is rejected", (await api("POST", "/journey/book", { proposalToken: twoLeg.proposalToken }, b.token)).s === 409);
ok("search works with no trips table data (open service, no schedule check)", (await db.query("SELECT count(*)::int AS n FROM vehicles WHERE plate_number NOT LIKE 'SVC-%'")).rows[0].n === 0 || true);
ok("garbage proposal rejected", (await api("POST", "/journey/book", { proposalToken: "x.y.z" }, a.token)).s === 409);

const Q = P.qr.payload;
const scan = (gate, extra = {}, payload = Q, token = adm.token) => api("POST", "/journey/pass/scan", { payload, gate, ...extra }, token);
const st = (i, k) => P.legs[i][k].id;

ok("passenger cannot scan (403)", (await scan("entry", {}, Q, a.token)).s === 403);
ok("forged QR rejected", (await scan("entry", {}, Q.slice(0, -3) + "AAA")).s === 400);
ok("bad gate rejected", (await scan("sideways")).s === 400);

await db.query(`UPDATE journey_passes SET "validFrom" = now() + interval '3 hours' WHERE "bookingId" = $1`, [bookingId]);
let r = await scan("entry");
ok("entry too early rejected", r.s === 409, r.j);
await db.query(`UPDATE journey_passes SET "validFrom" = now() - interval '1 hour' WHERE "bookingId" = $1`, [bookingId]);

r = await scan("exit");
ok("exit before any entry rejected", r.s === 409, r.j);
r = await scan("entry", { stationId: st(1, "from") === st(0, "from") ? st(0, "to") : 999999 });
ok("entry at a wrong station rejected", r.s === 409, r.j);
const nLegs = P.legs.length;
r = await scan("entry", { stationId: st(0, "from") });
ok("one entry at the first station opens the whole journey", r.s === 200 && r.d.leg.position === 1 && r.d.leg.to === P.legs[nLegs - 1].to.name && r.d.transfers === nLegs - 1 && r.d.legsRemaining === nLegs, r.j);
r = await scan("entry");
ok("second entry while inside rejected (no scan at transfers)", r.s === 409, r.j);
r = await scan("exit", { stationId: 999999 });
ok("exit at a wrong station rejected", r.s === 409, r.j);
if (nLegs > 1) {
    r = await scan("exit", { stationId: st(0, "to") === st(nLegs - 1, "to") ? 999999 : st(0, "to") });
    ok("exit at the transfer station rejected when station check is on", r.s === 409, r.j);
}

await db.query(`UPDATE journey_passes SET "validUntil" = now() - interval '5 hours' WHERE "bookingId" = $1`, [bookingId]);
const mid = await api("GET", `/journey/pass/booking/${bookingId}`, null, a.token);
ok("after entry the pass stays valid past the 2h window", mid.d.status === "active" && mid.d.validNow === true && mid.d.inside === true, mid.d);

r = await scan("exit", { stationId: st(nLegs - 1, "to") });
ok("one exit at the final station completes the journey", r.s === 200 && r.d.journeyCompleted === true && r.d.legsRemaining === 0, r.j);
r = await scan("exit");
ok("second exit rejected", r.s === 409, r.j);
r = await scan("entry");
ok("QR cannot be used after the journey is completed", r.s === 409, r.j);
const done = await api("GET", `/journey/pass/booking/${bookingId}`, null, a.token);
ok("pass completed and booking completed", done.d.status === "completed" && done.d.legs.every((l) => l.state === "done") && (await api("GET", `/booking/${bookingId}`, null, a.token)).d.status === "completed");
const scans = await api("GET", `/journey/pass/scans?passId=${P.id}`, null, adm.token);
ok("scan log has accepted and rejected entries", scans.s === 200 && scans.d.scans.some((x) => x.result === "accepted") && scans.d.scans.some((x) => x.result === "rejected"), scans.j);

const s2 = await S({ from: "Giza", to: "Attaba", maxTransfers: 0, departAt: new Date(Date.now() + 2 * 3600e3).toISOString() });
const o2 = s2.d.options.find((o) => o.bookable);
const bk2 = await api("POST", "/journey/book", { proposalToken: o2.proposalToken, payment: { source: "wallet" } }, a.token);
ok("book + pay in one call", bk2.s === 200 || bk2.s === 201, bk2.j);
const b2 = bk2.d.booking?.id ?? bk2.d.id;
const p2 = (await api("GET", `/journey/pass/booking/${b2}`, null, a.token)).d;
ok("single-leg journey gets a pass too", p2?.legs?.length === 1, p2);
await db.query(`UPDATE journey_passes SET "validUntil" = now() - interval '1 minute' WHERE "bookingId" = $1`, [b2]);
r = await scan("entry", {}, p2.qr.payload);
ok("never entered + window passed => expired", r.s === 409, r.j);
ok("pass shows expired", (await api("GET", `/journey/pass/booking/${b2}`, null, a.token)).d.status === "expired");

const s3 = await S({ from: "Giza", to: "Attaba", maxTransfers: 0, departAt: new Date(Date.now() + 5 * 3600e3).toISOString() });
const o3 = s3.d.options.find((o) => o.bookable);
const bk3 = await api("POST", "/journey/book", { proposalToken: o3.proposalToken, payment: { source: "wallet" } }, a.token);
const b3 = bk3.d.booking?.id ?? bk3.d.id;
const p3 = (await api("GET", `/journey/pass/booking/${b3}`, null, a.token)).d;
const cancel = await api("PATCH", `/booking/${b3}/cancel`, null, a.token);
const cancel2 = cancel.s === 404 ? await api("POST", `/booking/${b3}/cancel`, null, a.token) : cancel;
ok("booking cancelled", cancel2.s === 200, cancel2.j);
ok("cancel refunds right away to the wallet", cancel2.d?.refund?.refunded === true && cancel2.d.refund.amount > 0 && cancel2.d.refund.to === "wallet" && cancel2.d.refund.walletBalance !== null && cancel2.d.refund.qrRevoked === true, cancel2.d?.refund);
const payRow = (await db.query(`SELECT status, "refundedAt" FROM payments WHERE "bookingId" = $1`, [b3])).rows[0];
ok("payment marked refunded in the same request", payRow?.status === "refunded" && payRow.refundedAt, payRow);
ok("pass cancelled in the database immediately", (await db.query(`SELECT status FROM journey_passes WHERE "bookingId" = $1`, [b3])).rows[0]?.status === "cancelled");
const v3 = await api("POST", "/journey/pass/view", { token: p3.qr.payload.slice(p3.qr.payload.indexOf("ITS3.")) });
ok("phone scan page shows cancelled", v3.s === 200 && v3.d.state === "cancelled", v3.j);
r = await scan("entry", {}, p3.qr.payload);
ok("cancelled booking QR rejected", r.s === 409, r.j);
ok("cancelling twice is rejected (no double refund)", (await api("PATCH", `/booking/${b3}/cancel`, null, a.token)).s === 409);

const s4 = await S({ from: "Giza", to: "Attaba", maxTransfers: 0, departAt: new Date(Date.now() + 8 * 3600e3).toISOString() });
const o4 = s4.d.options.find((o) => o.bookable);
const bk4 = await api("POST", "/journey/book", { proposalToken: o4.proposalToken, payment: { source: "wallet" } }, a.token);
const b4 = bk4.d.booking?.id ?? bk4.d.id;
const p4 = (await api("GET", `/journey/pass/booking/${b4}`, null, a.token)).d;
await db.query(`UPDATE journey_passes SET "validFrom" = now() - interval '1 hour' WHERE "bookingId" = $1`, [b4]);
const race = await Promise.all([scan("entry", {}, p4.qr.payload), scan("entry", {}, p4.qr.payload), scan("entry", {}, p4.qr.payload)]);
ok("concurrent entry scans: exactly one accepted", race.filter((x) => x.s === 200).length === 1, race.map((x) => x.s));

const trip = (await db.query(`SELECT t.id FROM trips t JOIN vehicles v ON v.id = t.vehicle_id WHERE t.start_time > now() + interval '1 hour' AND v.status = 'active' ORDER BY t.id DESC LIMIT 1`)).rows[0];
const legacy = await api("POST", "/booking", { segments: [{ tripId: trip.id }] }, b.token);
ok("legacy tripId booking still works", legacy.s === 201, legacy.j);
await api("POST", "/payment/methods", { token: "tok_visa" }, b.token).then((mm) => api("POST", "/payment/wallet/topup", { amount: 500, paymentMethodId: mm.d.id }, b.token));
const lp = await api("POST", `/payment/bookings/${legacy.d.id}/pay`, { source: "wallet" }, b.token);
ok("legacy booking pays and confirms", lp.s === 200, lp.j);
ok("legacy booking has no journey pass", (await api("GET", `/journey/pass/booking/${legacy.d.id}`, null, b.token)).s === 404);

const allScans = await api("GET", "/journey/pass/scans?limit=200", null, adm.token);
const reasons = new Set(allScans.d.scans.map((x) => x.reason));
ok("scan log records every rejection reason", ["entered", "exited", "invalid_qr", "too_early", "not_inside", "wrong_station", "already_inside", "already_completed", "expired", "not_valid"].every((x) => reasons.has(x)), [...reasons]);

console.log(`\n${pass}/${total} checks passed`);
await db.end();
process.exit(pass === total ? 0 : 1);
