// Notifications (the bell): sign-in, welcome, and every booking status change.
// Run with the server on BASE_URL and db_uri pointing at the same database:  node --env-file=.env.development scripts/notification-test.mjs
import pg from "pg";
import { completeProfile } from "./test-profile.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const DB = process.env.db_uri ?? process.env.DB_URI;
if (!DB) { console.log("set db_uri to the same database the server uses"); process.exit(1); }

let pass = 0, total = 0;
const ok = (n, c, x) => { total++; if (c) { pass++; console.log("ok  ", n); } else console.log("FAIL:", n, x !== undefined ? JSON.stringify(x).slice(0, 600) : ""); };
const api = async (m, p, b, t, ua) => {
    const r = await fetch(B + p, { method: m, headers: { "content-type": "application/json", ...(t && { authorization: "Bearer " + t }), ...(ua && { "user-agent": ua }) }, body: b && JSON.stringify(b) });
    const j = await r.json().catch(() => null);
    return { s: r.status, d: j?.data, j };
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const db = new pg.Client({ connectionString: DB });
await db.connect();

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const make = async (n) => {
    const email = `${n}${Date.now()}${Math.floor(Math.random() * 1e4)}@nt.com`;
    await api("POST", "/auth/signup", { email, password: "Pass12345", username: `User${n} Nt`, phone: "01000000000" });
    const token = (await api("POST", "/auth/login", { email, password: "Pass12345" }, null, UA)).d.access_token;
    await completeProfile(B, token);
    return { email, token };
};
const list = async (t) => { await wait(300); return (await api("GET", "/notification", null, t)).d; };
const types = (d) => d.items.map((i) => i.type);

const a = await make("a"), b = await make("b");

// ---- welcome + sign-in
let n = await list(a.token);
ok("needs a token", (await api("GET", "/notification")).s === 401);
ok("signup gives a welcome notification", types(n).includes("welcome"), n);
const login = n.items.find((i) => i.type === "login");
ok("sign-in gives a 'new sign-in' notification", !!login, n);
ok("sign-in names the device", login?.body?.includes("Chrome on Windows") && login?.data?.device === "Chrome on Windows", login);
ok("unread count counts them", n.unread === 2, n);
ok("unread-count endpoint", (await api("GET", "/notification/unread-count", null, a.token)).d.unread === 2);

// ---- booking: pending -> confirmed
await api("POST", "/payment/wallet/topup", { amount: 500, paymentMethodId: (await api("GET", "/payment/methods", null, a.token)).d[0]?.id }, a.token);
const search = (h) => api("POST", "/journey/search", { from: "Giza", to: "Attaba", maxTransfers: 0, departAt: new Date(Date.now() + h * 3600e3).toISOString() }, a.token);
const s1 = await search(2);
const o1 = s1.d?.options?.find((o) => o.bookable);
ok("found a bookable trip", !!o1, s1.j);
const bk = await api("POST", "/journey/book", { proposalToken: o1.proposalToken }, a.token);
const bookingId = bk.d?.booking?.id;
ok("booked (pending)", bk.s === 201 && !!bookingId, bk.j);
n = await list(a.token);
const pending = n.items.find((i) => i.type === "booking_pending");
ok("pending booking -> notification", pending?.data?.bookingId === bookingId && pending.data.status === "pending" && pending.data.amount > 0, n.items[0]);

const pay = await api("POST", `/payment/bookings/${bookingId}/pay`, { source: "wallet" }, a.token);
ok("paid", pay.s === 200 || pay.s === 201, pay.j);
n = await list(a.token);
ok("confirmed -> notification", n.items[0]?.type === "booking_confirmed" && n.items[0].data.bookingId === bookingId, n.items[0]);

// ---- cancel a paid booking -> cancelled + refunded
const cancel = await api("PATCH", `/booking/${bookingId}/cancel`, null, a.token);
ok("cancelled", cancel.s === 200, cancel.j);
n = await list(a.token);
ok("cancelled -> notification with refund", n.items[0]?.type === "booking_cancelled" && n.items[0].data.refunded === true && /refunded/.test(n.items[0].body), n.items[0]);

// ---- pending that runs out of time -> expired (the server's expiry job picks it up within a minute)
const o2 = (await search(4)).d.options.find((o) => o.bookable);
const bk2 = await api("POST", "/journey/book", { proposalToken: o2.proposalToken }, a.token);
const b2 = bk2.d.booking.id;
await db.query(`UPDATE bookings SET "expiresAt" = now() - interval '1 minute' WHERE id = $1`, [b2]);
let expired = null;
for (let i = 0; i < 75 && !expired; i++) { expired = (await list(a.token)).items.find((x) => x.type === "booking_expired" && x.data.bookingId === b2); if (!expired) await wait(1000); }
ok("expired -> notification", !!expired);

// ---- completed: simulate the last exit (the gate writes the history row)
const o3 = (await search(6)).d.options.find((o) => o.bookable);
const bk3 = await api("POST", "/journey/book", { proposalToken: o3.proposalToken, payment: { source: "wallet" } }, a.token);
const b3 = bk3.d.booking?.id ?? bk3.d.id;
ok("book + pay in one call -> pending then confirmed", (await list(a.token)).items.slice(0, 2).map((i) => i.type).join() === "booking_confirmed,booking_pending");

// ---- read state, privacy
ok("another account sees none of these", !(await list(b.token)).items.some((i) => i.type.startsWith("booking_")));
const first = (await list(a.token)).items[0];
ok("other account cannot mark it read", (await api("PATCH", `/notification/${first.id}/read`, null, b.token)).s === 404);
const before = (await list(a.token)).unread;
const r1 = await api("PATCH", `/notification/${first.id}/read`, null, a.token);
ok("mark one read", r1.s === 200 && r1.d.unread === before - 1, r1.j);
ok("bad id -> 404", (await api("PATCH", "/notification/nope/read", null, a.token)).s === 404);
const r2 = await api("PATCH", "/notification/read-all", null, a.token);
ok("mark all read", r2.d.unread === 0 && (await list(a.token)).items.every((i) => i.read));
ok("clear", (await api("DELETE", "/notification", null, a.token)).d.unread === 0 && (await list(a.token)).items.length === 0);

console.log(`\n${pass}/${total} passed`);
await db.end();
process.exit(pass === total ? 0 : 1);
