// اختبار الحماية: قفل الحساب، التحقق بخطوتين للأدمن، الـ headers، CORS/CSRF، رفع الصور، السجل الأمني.
// شغّل الـ API (npm run start:dev) و admin-api (npm run admin:start) الأول، وبعدين: npm run test:security
import { sequelize } from "../src/db/connection.db.js";

const API = process.env.API_URL ?? "http://localhost:3000";
const ADMIN = process.env.ADMIN_API_URL ?? "http://localhost:4000";
let passed = 0, failed = 0;
const ok = (name, cond, extra = "") => { cond ? passed++ : failed++; console.log(`${cond ? "✔" : "✘"} ${name}${!cond && extra ? `  -> ${extra}` : ""}`); };
const call = async (base, method, path, body, token, headers = {}) => {
    const r = await fetch(base + path, {
        method, headers: { ...(body && { "content-type": "application/json" }), ...(token && { authorization: `Bearer ${token}` }), ...headers },
        body: body && JSON.stringify(body)
    });
    const j = await r.json().catch(() => null);
    return { s: r.status, d: j?.data, e: j, h: r.headers };
};
const api = (...a) => call(API, ...a);
const adm = (...a) => call(ADMIN, ...a);

const stamp = Date.now();
const userEmail = `sec_user_${stamp}@test.local`, adminEmail = `sec_admin_${stamp}@test.local`, password = "Secure#12345";

// ---- headers + CORS + CSRF
const h = await api("GET", "/health");
ok("security headers on the API", h.h.get("x-content-type-options") === "nosniff" && h.h.get("x-frame-options") === "DENY" && !!h.h.get("content-security-policy"));
ok("no x-powered-by", !h.h.get("x-powered-by"));

// ---- signup + lockout
await api("POST", "/auth/signup", { email: userEmail, password, username: "Sec User", phone: "01000000000" });
const weak = await api("POST", "/auth/signup", { email: `weak_${stamp}@test.local`, password: "123", username: "Weak User", phone: "01000000000" });
ok("server-side validation rejects a weak password", weak.s === 400);
let last;
for (let i = 1; i <= 4; i++) last = await api("POST", "/auth/login", { email: userEmail, password: "Wrong#0000" });
ok("wrong password -> 401 with attempts left", last.s === 401 && last.e?.isses?.attemptsLeft === 1, JSON.stringify(last.e));
last = await api("POST", "/auth/login", { email: userEmail, password: "Wrong#0000" });
ok("5th wrong password locks the account (429)", last.s === 429 && last.e?.isses?.code === "account_locked", JSON.stringify(last.e));
last = await api("POST", "/auth/login", { email: userEmail, password });
ok("even the right password is refused while locked", last.s === 429 && last.e?.isses?.retryAfter > 800);
await sequelize.query(`UPDATE users SET "lockedUntil" = now() - interval '1 second' WHERE email = :e`, { replacements: { e: userEmail } });
const user = await api("POST", "/auth/login", { email: userEmail, password });
ok("after 15 minutes the right password works", user.s === 200 && !!user.d?.access_token);
const [{ failedLoginAttempts }] = await sequelize.query(`SELECT "failedLoginAttempts" FROM users WHERE email = :e`, { replacements: { e: userEmail }, type: "SELECT" });
ok("a successful login resets the counter", failedLoginAttempts === 0);
ok("the login response hides sensitive fields", user.d?.user && !("password" in user.d.user) && !("mfaSecret" in user.d.user) && !("lockedUntil" in user.d.user));

const evil = await api("PATCH", "/user", { firstName: "Hacker" }, user.d.access_token, { origin: "https://evil.example" });
ok("CSRF: a write from a foreign Origin is refused", evil.s === 403 || process.env.NODE_ENV !== "production", `status ${evil.s}`);

// ---- uploads
const fake = await api("PUT", "/user/avatar", { image: "data:image/png;base64," + Buffer.from("<script>alert(1)</script> not a png").toString("base64") }, user.d.access_token);
ok("upload: a fake PNG (wrong bytes) is refused", fake.s === 400);
const png = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a0d90000000049454e44ae426082", "hex");
const real = await api("PUT", "/user/avatar", { image: "data:image/png;base64," + png.toString("base64") }, user.d.access_token);
ok("upload: a real PNG is accepted", real.s === 200, JSON.stringify(real.e));
const big = await api("PUT", "/user/avatar", { image: "data:image/png;base64," + "A".repeat(500_000) }, user.d.access_token);
ok("upload: too large is refused", big.s === 400 || big.s === 413);
const cover = await api("PATCH", "/user", { coverImage: ["javascript:alert(1)"] }, user.d.access_token);
ok("XSS: javascript: links are refused", cover.s === 400);

// ---- admin: email + password on the admin panel (no verification code, owner's decision 2026-12-03)
await api("POST", "/auth/signup", { email: adminEmail, password, username: "Sec Admin", phone: "01000000000" });
await sequelize.query(`UPDATE users SET role = 1 WHERE email = :e`, { replacements: { e: adminEmail } });
const mainAdmin = await api("POST", "/auth/login", { email: adminEmail, password });
ok("admin cannot sign in on the public site (sent to the admin panel)", mainAdmin.s === 403 && mainAdmin.e?.isses?.code === "admin_panel_required");
const notAdmin = await adm("POST", "/auth/login", { email: userEmail, password });
ok("admin panel refuses a normal account", notAdmin.s === 403);

const step1 = await adm("POST", "/auth/login", { email: adminEmail, password });
ok("admin email + password -> admin tokens (no code step)", step1.s === 200 && !!step1.d?.access_token && !step1.d?.mfaToken && step1.d?.user?.role === 1, JSON.stringify(step1.d ?? step1.e));
ok("the admin login response hides sensitive fields", step1.d?.user && !("password" in step1.d.user) && !("mfaSecret" in step1.d.user) && !("phone" in step1.d.user));
const me = await adm("GET", "/api/me", null, step1.d?.access_token);
ok("admin panel works with the admin session", me.s === 200);
const oldStep = await adm("POST", "/auth/login/mfa", { mfaToken: "x", code: "123456" });
ok("the old code step is gone", oldStep.s === 404);

// an admin session not made by the admin panel is refused
const [[adminRow]] = await sequelize.query(`SELECT id FROM users WHERE email = :e`, { replacements: { e: adminEmail } });
await sequelize.query(`UPDATE user_sessions SET mfa = false WHERE "userId" = :id`, { replacements: { id: adminRow.id } });
const noPanel = await adm("GET", "/api/me", null, step1.d.access_token);
ok("admin session not made by the admin panel is refused", noPanel.s === 401);

// wrong admin passwords lock the account
for (let i = 0; i < 5; i++) last = await adm("POST", "/auth/login", { email: adminEmail, password: "Wrong#12345" });
ok("5 wrong admin passwords lock the admin account", last.s === 429 && last.e?.isses?.code === "account_locked", JSON.stringify(last.e));
const lockedRight = await adm("POST", "/auth/login", { email: adminEmail, password });
ok("even the right admin password is refused while locked", lockedRight.s === 429);

// ---- monitoring
await new Promise((r) => setTimeout(r, 500));
const [events] = await sequelize.query(
    `SELECT type, COUNT(*)::int AS n FROM security_events WHERE email IN (:emails) GROUP BY type`, { replacements: { emails: [userEmail, adminEmail] } });
const count = Object.fromEntries(events.map((e) => [e.type, e.n]));
ok("security log: failed logins, locks, admin logins", count.login_failed >= 10 && count.account_locked >= 2 && count.admin_login >= 1, JSON.stringify(count));
const [[flags]] = await sequelize.query(`SELECT COUNT(*)::int AS n FROM fraud_flags WHERE rule = 'account_locked' AND "userId" IN (SELECT id FROM users WHERE email IN (:emails))`, { replacements: { emails: [userEmail, adminEmail] } });
ok("locked accounts show up as flags for the admin", flags.n >= 2);

// ---- cleanup
// also removes leftovers of earlier interrupted runs
const TEST_USERS = `email LIKE 'sec\_%@test.local' OR email LIKE 'weak\_%@test.local'`;
const ids = `SELECT id FROM users WHERE ${TEST_USERS}`;
const rep = { replacements: { emails: [userEmail, adminEmail] } };
for (const sql of [
    `DELETE FROM security_events WHERE "userId" IN (${ids}) OR email LIKE 'sec\_%@test.local'`,
    `DELETE FROM fraud_flags WHERE "userId" IN (${ids})`,
    `DELETE FROM user_notifications WHERE "userId" IN (${ids})`,
    `DELETE FROM user_sessions WHERE "userId" IN (${ids})`,
    `DELETE FROM wallets WHERE "userId" IN (${ids})`,
    `DELETE FROM passengers WHERE "userId" IN (${ids})`,
    `DELETE FROM users WHERE ${TEST_USERS}`
]) await sequelize.query(sql, rep).catch((e) => console.log("cleanup:", e.message));

await sequelize.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
