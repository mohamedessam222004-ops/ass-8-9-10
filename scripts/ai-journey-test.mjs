import { completeProfile } from "./test-profile.mjs";
const B = process.env.BASE_URL ?? "http://localhost:3000";

let pass = 0, total = 0;
const ok = (n, c, x) => { total++; if (c) pass++; console.log(`  ${c ? "[OK]  " : "[FAIL]"} ${n}`); if (!c && x !== undefined) console.log("        ->", JSON.stringify(x).slice(0, 500)); return c; };
const api = async (m, p, b, t) => {
    const r = await fetch(B + p, { method: m, headers: { "content-type": "application/json", ...(t && { authorization: "Bearer " + t }) }, body: b && JSON.stringify(b) });
    const j = await r.json().catch(() => null);
    return { s: r.status, d: j?.data, j };
};

const email = `ai${Date.now()}@test.com`;
await api("POST", "/auth/signup", { email, password: "Pass12345", username: "Ai Tester", phone: "01000000000" });
const token = (await api("POST", "/auth/login", { email, password: "Pass12345" })).d?.access_token;
if (token) await completeProfile(B, token);
if (!ok("login", token)) process.exit(1);

const health = await api("GET", "/journey/recommend/health", null, token);
if (!ok("ai-service reachable", health.d?.reachable, health.d)) process.exit(1);

const card = await api("POST", "/payment/methods", { token: "tok_visa" }, token);
await api("POST", "/payment/wallet/topup", { amount: 2000, paymentMethodId: card.d?.id }, token);

const cases = [
    { name: "من موقعي (ميدان التحرير lat/lng) -> اسم محطة بالعربي", from: { lat: 30.0444, lng: 31.2357 }, to: "حلوان" },
    { name: "بالاسم الإنجليزي -> بالاسم", from: "Helwan", to: "Giza" },
    { name: "بتفضيل الأرخص", from: "Attaba", to: "Helwan", preferences: { cost_weight: 1, time_weight: 0, transfer_weight: 0, distance_weight: 0 } }
];

let booked = null;
for (const c of cases) {
    console.log(`\n${c.name}`);
    const r = await api("POST", "/journey/recommend", { from: c.from, to: c.to, preferences: c.preferences, departAt: new Date(Date.now() + 3600e3).toISOString() }, token);
    if (!ok("recommend 200", r.s === 200, r.j)) continue;
    const opts = r.d.options ?? [];
    ok(`فيه أكتر من ترشيح (${opts.length})`, opts.length >= 2, opts.length);
    ok("كل ترشيح فيه شرح عربي + badges", opts.every((o) => o.ai?.explanation?.ar && Array.isArray(o.ai?.badges)));
    const bookable = opts.filter((o) => o.bookable && o.proposalToken);
    ok(`فيه ترشيحات قابلة للحجز (${bookable.length})`, bookable.length > 0, opts.map((o) => o.note));
    for (const o of opts.slice(0, 4)) {
        console.log(`        #${o.ai?.rank} ${o.bookable ? "✔" : "✘"} ${o.totalPrice ?? "-"} EGP, ${o.ai?.estimatedMinutes} min, legs=${o.legs?.length ?? 0} [${(o.ai?.badges ?? []).join(",")}] ${o.note ?? ""}`);
    }
    if (!booked) booked = bookable.sort((x, y) => (y.legs?.length ?? 0) - (x.legs?.length ?? 0))[0];
}

console.log("\nحجز كل مقاطع المسار المرشّح مرة واحدة + الدفع");
if (ok("اتختار ترشيح للحجز", booked)) {
    const bk = await api("POST", "/journey/book", { proposalToken: booked.proposalToken, payment: { source: "wallet" } }, token);
    ok("book + pay", bk.s === 201 || bk.s === 200, bk.j);
    const bookingId = bk.d?.booking?.id ?? bk.d?.id;
    const detail = await api("GET", `/booking/${bookingId}`, null, token);
    ok(`الحجز confirmed وفيه ${booked.legs.length} مقطع`, detail.d?.status === "confirmed" && detail.d?.segments?.length === booked.legs.length, detail.d?.status);
    ok("السعر المدفوع = السعر المعروض", Math.abs(Number(detail.d?.totalCost) - booked.totalPrice) < 0.01, { paid: detail.d?.totalCost, shown: booked.totalPrice });
    const passRes = await api("GET", `/journey/pass/booking/${bookingId}`, null, token);
    ok("QR واحد للرحلة كلها", passRes.s === 200 && passRes.d?.qr && passRes.d?.legs?.length === booked.legs.length, passRes.j);
    ok("proposal مايتحجزش مرتين", (await api("POST", "/journey/book", { proposalToken: booked.proposalToken }, token)).s === 409);
}

console.log(`\n${pass}/${total} passed`);
process.exit(pass === total ? 0 : 1);
