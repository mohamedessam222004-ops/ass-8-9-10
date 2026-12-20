// Train booking with a change: class filter, a trip with two trains in one booking, its seats and its QR pass.
// Run with the backend up:  db_uri=... node scripts/rail-connection-test.mjs
import { completeProfile } from "./test-profile.mjs";
import { connectionsFor } from "../src/modules/rail/rail.service.js";

const B = process.env.BASE_URL ?? "http://localhost:3000";
let pass = 0, total = 0;
const ok = (n, c, x) => { total++; if (c) pass++; else console.log("FAIL:", n, x !== undefined ? JSON.stringify(x).slice(0, 600) : ""); };
const api = async (m, p, b, t) => {
    const r = await fetch(B + p, { method: m, headers: { "content-type": "application/json", ...(t && { authorization: "Bearer " + t }) }, body: b && JSON.stringify(b) });
    const j = await r.json().catch(() => null);
    return { s: r.status, d: j?.data, j };
};
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date());
const tom = new Date(Date.parse(today + "T12:00:00Z") + 864e5).toISOString().slice(0, 10);

const email = `rail${Date.now()}@jp.com`;
await api("POST", "/auth/signup", { email, password: "Pass12345", username: "Rail Tester", phone: "01000000000" });
const token = (await api("POST", "/auth/login", { email, password: "Pass12345" })).d.access_token;
await completeProfile(B, token);
const m = await api("POST", "/payment/methods", { token: "tok_visa" }, token);
await api("POST", "/payment/wallet/topup", { amount: 5000, paymentMethodId: m.d.id }, token);

const s = await api("GET", `/rail/search?from=CAI&to=ASY&date=${tom}&class=second`);
ok("class filter keeps only the chosen class", s.s === 200 && s.d.outbound.length > 0 && s.d.outbound.every((t) => t.classes.length === 1 && t.classes[0].code === "second"), s.d);

const conns = await connectionsFor("TNT", "ASW", tom, { cls: null, passengers: 1 });
ok("a trip with one change is found (Tanta -> Aswan)", conns.length > 0);
const c = conns[0], cls = c.classes[0];
const seatsFor = async (leg, code) => {
    const map = (await api("GET", `/rail/seats?${new URLSearchParams({ train: leg.train, date: leg.travelDate, from: leg.from.code, to: leg.to.code, class: code })}`)).d;
    const coach = map.coaches.find((k) => k.seats.some((x) => !x.taken));
    return [{ coach: coach.coach, seat: coach.seats.find((x) => !x.taken).seat }];
};
const legs = await Promise.all(c.legs.map(async (l, k) => ({ direction: "outbound", train: l.train, date: l.travelDate, from: l.from.code, to: l.to.code, class: cls.parts[k].code, seats: await seatsFor(l, cls.parts[k].code) })));

const wrongOrder = await api("POST", "/rail/book", { passengers: 1, legs: [legs[1], legs[0]] }, token);
ok("second train before the first is rejected", wrongOrder.s === 400, wrongOrder.j);

const bk = await api("POST", "/rail/book", { passengers: 1, legs, payment: { source: "wallet" } }, token);
ok("book + pay a trip with a change (two trains, one booking)", bk.s === 200 || bk.s === 201, bk.j);
const bookingId = bk.d?.booking?.id ?? bk.d?.id;
ok("the summary has both trains", bk.d?.rail?.length === 2 && bk.d.rail[0].train === c.legs[0].train && bk.d.rail[1].train === c.legs[1].train, bk.d?.rail);
const id = bookingId ?? bk.d?.payment?.bookingId;
const pass2 = await api("GET", `/journey/pass/booking/${id}`, null, token);
ok("one QR pass with two legs", pass2.s === 200 && pass2.d.legs.length === 2, pass2.j);
const det = await api("GET", "/journey/pass", null, token);
const p = det.d?.passes?.find((x) => x.bookingId === id);
ok("my tickets show the two trains in order", p?.rail?.length === 2 && p.rail[0].train === c.legs[0].train, p?.rail);

const again = await api("POST", "/rail/book", { passengers: 1, legs }, token);
ok("the same seats cannot be booked twice", again.s === 409, again.j);

console.log(`\n${pass}/${total} checks passed`);
process.exit(pass === total ? 0 : 1);
