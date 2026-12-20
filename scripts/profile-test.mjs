// My Profile: read, change name / phone, photo, delete the account.
// Run with the server on BASE_URL and db_uri pointing at the same database:  node --env-file=.env.development scripts/profile-test.mjs
import pg from "pg";
import { completeProfile } from "./test-profile.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const DB = process.env.db_uri ?? process.env.DB_URI;
if (!DB) { console.log("set db_uri to the same database the server uses"); process.exit(1); }
let pass = 0, total = 0;
const ok = (n, c, x) => { total++; if (c) { pass++; console.log("ok  ", n); } else console.log("FAIL:", n, x !== undefined ? JSON.stringify(x).slice(0, 500) : ""); };
const api = async (m, p, b, t) => {
    const r = await fetch(B + p, { method: m, headers: { "content-type": "application/json", ...(t && { authorization: "Bearer " + t }) }, body: b && JSON.stringify(b) });
    const j = await r.json().catch(() => null);
    return { s: r.status, d: j?.data, j };
};
const db = new pg.Client({ connectionString: DB });
await db.connect();
const make = async (n) => {
    const email = `${n}${Date.now()}${Math.floor(Math.random() * 1e4)}@pf.com`;
    await api("POST", "/auth/signup", { email, password: "Pass12345", username: `Sara Nabil`, phone: "01012345678" });
    const token = (await api("POST", "/auth/login", { email, password: "Pass12345" })).d.access_token;
    return { email, token };
};
const a = await make("a");

let r = await api("GET", "/user/me", null, a.token);
ok("needs a token", (await api("GET", "/user/me")).s === 401);
ok("read profile: name, email, decrypted phone, hasPassword", r.s === 200 && r.d.fullName === "Sara Nabil" && r.d.email === a.email && r.d.phone === "01012345678" && r.d.hasPassword === true, r.d);

r = await api("PATCH", "/user/me", { fullName: "  Sara   Ahmed Nabil " }, a.token);
ok("change name (3 words, extra spaces)", r.s === 200 && r.d.firstName === "Sara" && r.d.lastName === "Ahmed Nabil", r.j);
ok("name in Arabic", (await api("PATCH", "/user/me", { fullName: "سارة نبيل" }, a.token)).d?.fullName === "سارة نبيل");
ok("one word rejected", (await api("PATCH", "/user/me", { fullName: "Sara" }, a.token)).s === 400);
ok("digits in name rejected", (await api("PATCH", "/user/me", { fullName: "Sara N4bil" }, a.token)).s === 400);
r = await api("PATCH", "/user/me", { phone: "0111 222 3333" }, a.token);
ok("change phone", r.s === 200 && r.d.phone === "01112223333", r.j);
ok("phone stored encrypted", !(await db.query("SELECT phone FROM users WHERE email=$1", [a.email])).rows[0].phone.includes("0111222"));
ok("bad phone rejected", (await api("PATCH", "/user/me", { phone: "12ab" }, a.token)).s === 400);
r = await api("PATCH", "/user/me", { phone: "" }, a.token);
ok("remove phone", r.s === 200 && r.d.phone === null, r.j);
ok("add phone again", (await api("PATCH", "/user/me", { phone: "01098765432" }, a.token)).d?.phone === "01098765432");
ok("nothing to update -> 400", (await api("PATCH", "/user/me", {}, a.token)).s === 400);
ok("old PATCH /user can no longer set the photo", (await api("PATCH", "/user", { image: "javascript:alert(1)" }, a.token)).s === 400);
const img = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP" + "A".repeat(200) + "==";
ok("photo set", (await api("PUT", "/user/avatar", { image: img }, a.token)).s === 200 && (await api("GET", "/user/me", null, a.token)).d.image === img);
ok("photo removed", (await api("DELETE", "/user/avatar", null, a.token)).s === 200 && (await api("GET", "/user/me", null, a.token)).d.image === null);

// ---- delete
await completeProfile(B, a.token, { fullName: "Sara Nabil" });
ok("delete needs DELETE", (await api("DELETE", "/user/me", { password: "Pass12345" }, a.token)).s === 400);
ok("delete needs the password", (await api("DELETE", "/user/me", { confirm: "DELETE" }, a.token)).s === 400);
ok("wrong password", (await api("DELETE", "/user/me", { confirm: "DELETE", password: "Wrong12345" }, a.token)).s === 401);
// an upcoming paid trip blocks it
await api("POST", "/payment/wallet/topup", { amount: 300, paymentMethodId: (await api("GET", "/payment/methods", null, a.token)).d[0].id }, a.token);
const s = await api("POST", "/journey/search", { from: "Giza", to: "Attaba", maxTransfers: 0, departAt: new Date(Date.now() + 5 * 3600e3).toISOString() }, a.token);
const o = s.d.options.find((x) => x.bookable);
const paid = await api("POST", "/journey/book", { proposalToken: o.proposalToken, payment: { source: "wallet" } }, a.token);
const paidId = paid.d.booking?.id ?? paid.d.id;
r = await api("DELETE", "/user/me", { confirm: "DELETE", password: "Pass12345" }, a.token);
ok("upcoming paid trip blocks the delete (409)", r.s === 409, r.j);
await api("PATCH", `/booking/${paidId}/cancel`, null, a.token);
// an unpaid booking is released by the delete
const s2 = await api("POST", "/journey/search", { from: "Giza", to: "Attaba", maxTransfers: 0, departAt: new Date(Date.now() + 6 * 3600e3).toISOString() }, a.token);
const pend = await api("POST", "/journey/book", { proposalToken: s2.d.options.find((x) => x.bookable).proposalToken }, a.token);
await api("POST", "/user/favorites", { label: "Home", stationId: (await api("GET", "/journey/places?q=helwan", null, a.token)).d.places[0].stationIds[0] }, a.token);
const uid = (await db.query("SELECT id FROM users WHERE email=$1", [a.email])).rows[0].id;
r = await api("DELETE", "/user/me", { confirm: "DELETE", password: "Pass12345" }, a.token);
ok("account deleted", r.s === 200 && r.d.deleted === true, r.j);
const row = (await db.query(`SELECT * FROM users WHERE id=$1`, [uid])).rows[0];
ok("personal data erased", row.email !== a.email && !row.password && !row.phone && !row.nationalIdHash && !row.nationalId && !row.DOB && !row.image && row.firstName === "Deleted" && row.isActive === false, row);
ok("the old token stops working", (await api("GET", "/user/me", null, a.token)).s >= 401);
ok("cannot sign in any more", (await api("POST", "/auth/login", { email: a.email, password: "Pass12345" })).s === 401);
for (const t of ["user_sessions", "favorite_locations", "payment_methods", "user_notifications"]) {
    const n = (await db.query(`SELECT count(*)::int n FROM ${t} WHERE "userId"=$1`, [uid]).catch(() => ({ rows: [{ n: "?" }] }))).rows[0].n;
    ok(`${t} deleted`, n === 0, n);
}
ok("unpaid booking released", (await db.query("SELECT status FROM bookings WHERE id=$1", [pend.d.booking.id])).rows[0].status === "cancelled");
ok("payments kept for the accounts", (await db.query(`SELECT count(*)::int n FROM payments WHERE "userId"=$1`, [uid])).rows[0].n > 0);
const again = await api("POST", "/auth/signup", { email: a.email, password: "Pass12345", username: "Sara Nabil", phone: "01000000000" });
ok("the same email can sign up again", again.s === 201 || again.s === 200, again.j);

console.log(`\n${pass}/${total} passed`);
await db.end();
process.exit(pass === total ? 0 : 1);
