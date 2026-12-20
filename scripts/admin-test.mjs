// اختبار: البيانات الإجبارية (onboarding) + نقاط المكافأة + الباك اند المنفصل للأدمن (admin-api).
// محتاج: الباك اند (npm run start:dev) + admin-api (npm run admin:start) + خدمة الـ AI اختيارية.
// تشغيل:  npm run test:admin     (BASE_URL / ADMIN_URL لو الـ ports مختلفة)
import { adminLogin } from "./lib/admin-login.mjs";
import fs from "node:fs";
import pg from "pg";
import { completeProfile, makeNationalId } from "./test-profile.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const A = process.env.ADMIN_URL ?? "http://localhost:4000";
const env = fs.existsSync(".env.development")
    ? Object.fromEntries(fs.readFileSync(".env.development", "utf8").split(/\r?\n/).filter((l) => /^\w+\s*=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^"|"$/g, "")]))
    : {};
const db = new pg.Client({ connectionString: process.env.db_uri ?? env.db_uri });
await db.connect();

let pass = 0, total = 0;
const ok = (n, c, x) => { total++; if (c) pass++; console.log(`  ${c ? "[OK]  " : "[FAIL]"} ${n}`); if (!c && x !== undefined) console.log("        ->", JSON.stringify(x).slice(0, 600)); return Boolean(c); };
const call = async (base, m, p, b, t) => {
    const r = await fetch(base + p, { method: m, headers: { "content-type": "application/json", ...(t && { authorization: "Bearer " + t }) }, body: b && JSON.stringify(b) });
    const j = await r.json().catch(() => null);
    return { s: r.status, d: j?.data, j };
};
const api = (...a) => call(B, ...a);
const adm = (...a) => call(A, ...a);
const make = async (n) => {
    const email = `${n}${Date.now()}${Math.floor(Math.random() * 1e4)}@adm.test`;
    await api("POST", "/auth/signup", { email, password: "Pass12345", username: "Sara Hassan", phone: "01000000000" });
    const login = await api("POST", "/auth/login", { email, password: "Pass12345" });
    return { email, token: login.d?.access_token, login };
};
const bookTwoLeg = async (token, departAt) => {
    const s = await api("POST", "/journey/search", { from: "Helwan", to: "Attaba", ...(departAt && { departAt }) }, token);
    const o = s.d?.options?.find((x) => x.bookable && x.legs.length === 2);
    if (!o) return { s: 0, j: s.j };
    return api("POST", "/journey/book", { proposalToken: o.proposalToken, payment: { source: "wallet" } }, token);
};

// ================================================================ 1) onboarding
console.log("\n1) البيانات الإجبارية بعد تسجيل الدخول");
const u = await make("onb");
ok("الـ login بيقول إن البروفايل ناقص", u.login.d?.profile?.complete === false && ["dateOfBirth", "nationalId", "paymentMethod"].every((m) => u.login.d.profile.missing.includes(m)), u.login.d?.profile);
const s0 = await api("POST", "/journey/search", { from: "Helwan", to: "Attaba" }, u.token);
const firstOption = s0.d?.options?.find((x) => x.bookable);
let r = await api("POST", "/journey/book", { proposalToken: firstOption?.proposalToken }, u.token);
ok("الحجز مقفول قبل إكمال البيانات (403 profile_incomplete)", r.s === 403 && r.j?.isses?.code === "profile_incomplete", r.j);
r = await api("POST", "/chat/message", { text: "عاوز اروح العتبة من حلوان" }, u.token);
r = await api("POST", "/chat/message", { conversationId: r.d?.conversationId, text: "احجز 1" }, u.token);
ok("المساعد كمان بيطلب إكمال البيانات", r.d?.reply?.intent === "profile_incomplete", r.d?.reply);
ok("رقم قومي ناقص (400)", (await api("PUT", "/user/onboarding", { fullName: "Sara Hassan", dateOfBirth: "1998-05-20", nationalId: "2980520011" }, u.token)).s === 400);
ok("رقم قومي تاريخه مش مطابق لتاريخ الميلاد (400)", (await api("PUT", "/user/onboarding", { fullName: "Sara Hassan", dateOfBirth: "1998-05-20", nationalId: "29805210112345" }, u.token)).s === 400);
ok("رقم قومي بكود محافظة غلط (400)", (await api("PUT", "/user/onboarding", { dateOfBirth: "1998-05-20", nationalId: "29805209912345" }, u.token)).s === 400);
ok("سن أقل من المسموح (400)", (await api("PUT", "/user/onboarding", { fullName: "Sara Hassan", dateOfBirth: new Date(Date.now() - 5 * 365 * 864e5).toISOString().slice(0, 10) }, u.token)).s === 400);
const nid = makeNationalId(new Date(Date.UTC(1998, 4, 20)));
r = await api("PUT", "/user/onboarding", { fullName: "Sara Hassan", dateOfBirth: nid.dateOfBirth, nationalId: nid.nationalId }, u.token);
ok("البيانات اتحفظت وفاضل وسيلة الدفع بس", r.s === 200 && r.d.missing.join() === "paymentMethod" && r.d.profile.age >= 27, r.j);
ok("الرقم القومي بيرجع متخبي (آخر 4 بس)", r.d?.profile?.nationalId === "**********" + nid.nationalId.slice(-4));
const me = await api("GET", "/user", null, u.token);
ok("الرقم القومي مش موجود في /user", me.s === 200 && !("nationalId" in me.d) && !("nationalIdHash" in me.d), Object.keys(me.d ?? {}));
const other = await make("dup");
ok("نفس الرقم القومي على حساب تاني (409)", (await api("PUT", "/user/onboarding", { dateOfBirth: nid.dateOfBirth, nationalId: nid.nationalId }, other.token)).s === 409);
const card = await api("POST", "/payment/methods", { token: "tok_visa" }, u.token);
r = await api("GET", "/user/profile-status", null, u.token);
ok("بعد إضافة كارت البروفايل كامل", r.d?.complete === true && r.d.missing.length === 0, r.d);

// ================================================================ 2) loyalty
console.log("\n2) نقاط المكافأة (10 نقط لكل تذكرة، كل 100 نقطة = 10 ج.م)");
await api("POST", "/payment/wallet/topup", { amount: 1000, paymentMethodId: card.d?.id }, u.token);
let loyalty = (await api("GET", "/user/loyalty", null, u.token)).d;
ok("بداية: 0 نقطة", loyalty?.points === 0 && loyalty.pointsPerTicket === 10 && loyalty.rewardEvery === 100 && loyalty.rewardEgp === 10, loyalty);
const balanceOf = async () => Number((await api("GET", "/payment/wallet", null, u.token)).d?.balance);
let paidTotal = 0;
for (let i = 1; i <= 4; i++) { const b = await bookTwoLeg(u.token); paidTotal += Number(b.d?.booking?.totalCost ?? 0); if (!b.d?.payment) console.log("        booking failed", JSON.stringify(b.j).slice(0, 200)); }
loyalty = (await api("GET", "/user/loyalty", null, u.token)).d;
ok("4 رحلات × 2 تذكرة = 80 نقطة", loyalty?.points === 80, loyalty);
const before = await balanceOf();
const fifth = await bookTwoLeg(u.token);
const after = await balanceOf();
loyalty = (await api("GET", "/user/loyalty", null, u.token)).d;
ok("الرحلة الخامسة وصّلت 100 نقطة: اتحولوا 10 ج.م في المحفظة والنقاط رجعت 0", loyalty?.points === 0 && Math.abs(after - (before - Number(fifth.d?.booking?.totalCost) + 10)) < 0.01, { loyalty, before, after, cost: fifth.d?.booking?.totalCost });
ok("المكافأة ظاهرة في سجل المحفظة", (await api("GET", "/payment/wallet/transactions", null, u.token)).d?.transactions?.some((t) => t.reason === "loyalty_reward" && Number(t.amount) === 10));
const later = await bookTwoLeg(u.token, new Date(Date.now() + 5 * 3600e3).toISOString());
ok("حجز جديد +20 نقطة", (await api("GET", "/user/loyalty", null, u.token)).d?.points === 20);
await api("PATCH", `/booking/${later.d?.booking?.id}/cancel`, {}, u.token);
ok("إلغاء الحجز شال النقاط بتاعته", (await api("GET", "/user/loyalty", null, u.token)).d?.points === 0);

// ================================================================ 3) admin api
console.log("\n3) الباك اند بتاع الأدمن");
ok("admin-api شغال", (await adm("GET", "/health")).d === undefined && (await fetch(A + "/health")).ok);
r = await adm("POST", "/auth/login", { email: u.email, password: "Pass12345" });
ok("حساب عادي مايدخلش لوحة الأدمن (403)", r.s === 403, r.j);
ok("توكن راكب مرفوض على admin-api (403)", (await adm("GET", "/api/overview", null, u.token)).s === 403);
const boss = await make("boss");
await db.query("UPDATE users SET role = 1 WHERE email = $1", [boss.email]);
r = await api("POST", "/auth/login", { email: boss.email, password: "Pass12345" });
ok("الأدمن مايدخلش من الموقع العادي (لازم لوحة الأدمن + كود الموبايل)", r.s === 403 && r.j?.isses?.code === "admin_panel_required", r.j);
r = await adm("POST", "/auth/login", { email: boss.email, password: "Pass12345" });
ok("الأدمن يدخل لوحة الأدمن بالإيميل والباسورد بس (من غير كود)", r.s === 200 && !!r.d?.access_token && !r.d?.mfaToken, r.j);
const bossMain = await adminLogin(boss.email, "Pass12345");
ok("الأدمن ياخد توكنز من admin-api", !!bossMain.access_token && bossMain.user.role === 1);
ok("الأدمن مش محتاج يكمّل بيانات راكب", bossMain?.profile?.complete === true, bossMain?.profile);
const T = bossMain.access_token;
// تحويل من الموقع العادي
const ho = await api("POST", "/auth/admin-handoff", {}, bossMain.access_token);
ok("الموقع العادي بيدّي الأدمن كود تحويل", ho.s === 200 && ho.d?.code && /^http/.test(ho.d.adminUrl), ho.j);
r = await adm("POST", "/auth/handoff", { code: ho.d?.code });
ok("لوحة الأدمن بتبدّل الكود بتوكنز", r.s === 200 && r.d?.access_token && r.d.user.email === boss.email, r.j);
ok("الكود مينفعش يتستخدم مرتين (401)", (await adm("POST", "/auth/handoff", { code: ho.d?.code })).s === 401);
ok("راكب مياخدش كود تحويل (403)", (await api("POST", "/auth/admin-handoff", {}, u.token)).s === 403);
ok("كود مزوّر مرفوض (401)", (await adm("POST", "/auth/handoff", { code: "abc.def.ghi" })).s === 401);

const ov = await adm("GET", "/api/overview", null, T);
ok("النظرة العامة: العملاء والنشطين والرحلات والإيراد", ov.s === 200 && ov.d.users.customers > 0 && ov.d.users.active30d > 0 && ov.d.users.activeToday > 0 && ov.d.revenue.gross > 0 && ov.d.daily.length >= 28, ov.j);
const list = await adm("GET", `/api/customers?q=${encodeURIComponent(u.email)}`, null, T);
const row = list.d?.customers?.[0];
ok("قايمة العملاء + البحث", list.s === 200 && list.d.total === 1 && row.email === u.email && row.verified === true, list.j);
ok("إحصائيات العميل: رحلات ومدفوع ونقاط ورصيد", row?.bookings === 5 && row.spent > 0 && row.balance > 0 && row.points === 0, row);
const detail = await adm("GET", `/api/customers/${row?.id}`, null, T);
ok("تفاصيل العميل: البروفايل والحجوزات والمدفوعات والمكافآت", detail.s === 200 && detail.d.bookings.length >= 5 && detail.d.payments.length >= 5 && detail.d.loyalty.totalRewardsEgp === 10 && detail.d.profile.complete === true, detail.j);
ok("الرقم القومي متخبي في لوحة الأدمن كمان", !JSON.stringify(detail.d).includes(nid.nationalId));
const trips = await adm("GET", `/api/trips?status=all&q=${encodeURIComponent(u.email)}`, null, T);
ok("الرحلات بالمقاطع والدفع", trips.s === 200 && trips.d.total === 6 && trips.d.trips[0].legs.length === 2 && trips.d.trips.some((t) => t.status === "cancelled"), trips.j);
await db.query(`UPDATE bookings SET status = 'completed' WHERE id = $1`, [fifth.d?.booking?.id]);
const done = await adm("GET", `/api/trips?q=${encodeURIComponent(u.email)}`, null, T);
ok("الرحلات اللي تمت (الافتراضي completed)", done.d?.total === 1 && done.d.trips[0].status === "completed");
const pays = await adm("GET", `/api/payments?q=${encodeURIComponent(u.email)}`, null, T);
ok("المدفوعات + الملخص", pays.s === 200 && pays.d.total >= 5 && pays.d.summary.approved?.count >= 4 && pays.d.payments[0].customer.email === u.email, pays.j);
ok("فلتر غلط (400)", (await adm("GET", "/api/payments?status=xyz", null, T)).s === 400);

// block
r = await adm("PATCH", `/api/customers/${row?.id}/block`, { blocked: true }, T);
ok("بلوك للعميل", r.s === 200 && r.d.isActive === false, r.j);
ok("العميل المتبلك اتطرد من جلسته", (await api("GET", "/user", null, u.token)).s >= 400);
ok("العميل المتبلك مايقدرش يسجل دخول", (await api("POST", "/auth/login", { email: u.email, password: "Pass12345" })).s >= 400);
ok("فلتر المتبلكين", (await adm("GET", `/api/customers?status=blocked&q=${encodeURIComponent(u.email)}`, null, T)).d?.total === 1);
r = await adm("PATCH", `/api/customers/${row?.id}/block`, { blocked: false }, T);
ok("فك البلوك ويرجع يدخل", r.d?.isActive === true && (await api("POST", "/auth/login", { email: u.email, password: "Pass12345" })).s === 200);
const bossId = (await db.query("SELECT id FROM users WHERE email = $1", [boss.email])).rows[0].id;
ok("مينفعش بلوك لأدمن من اللوحة (403)", (await adm("PATCH", `/api/customers/${bossId}/block`, { blocked: true }, T)).s === 403);
ok("التقارير القديمة متاحة من admin-api كمان", (await adm("GET", "/admin/reports/overview", null, T)).s === 200);

await db.end();
console.log(`\n${pass}/${total} passed`);
process.exit(pass === total ? 0 : 1);
