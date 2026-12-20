
import { completeProfile } from "./test-profile.mjs";
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

const results = [];
const check = (name, condition, details) => {
    results.push({ name, pass: Boolean(condition) });
    console.log(`  ${condition ? "[OK]  " : "[FAIL]"} ${name}`);
    if (!condition && details !== undefined) {
        console.log(`         -> ${JSON.stringify(details).slice(0, 300)}`);
    }
    return Boolean(condition);
};

const api = async (method, path, body, token) => {
    const response = await fetch(BASE + path, {
        method,
        headers: {
            "content-type": "application/json",
            ...(token && { authorization: `Bearer ${token}` })
        },
        body: body !== undefined ? JSON.stringify(body) : undefined
    });
    let json = null;
    try { json = await response.json(); } catch { }
    return { status: response.status, data: json?.data, error: json?.error_message };
};

const register = async (label) => {
    const email = `smoke.${label}.${Date.now()}@example.com`;
    const password = "Smoke#12345";
    const signup = await api("POST", "/auth/signup", { email, password, username: `Smoke ${label}`, phone: "01000000000" });
    const login = await api("POST", "/auth/login", { email, password });
    if (login.data?.access_token) await completeProfile(BASE, login.data.access_token, { fullName: `Smoke ${label}` });
    return { email, password, signup, token: login.data?.access_token, refresh: login.data?.refresh_token };
};

console.log(`\nSmoke test on ${BASE}\n`);

try {
    const ping = await fetch(BASE + "/");
    if (!ping.ok) throw new Error(`status ${ping.status}`);
} catch (error) {
    console.log(`[FAIL] السيرفر مش شغال على ${BASE} (${error.message}). شغّله الأول بـ npm run start:dev`);
    process.exit(1);
}

console.log("1) الحسابات والتوكن");
const alice = await register("alice");
const bob = await register("bob");
check("signup + login لمستخدم A", alice.signup.status === 201 && alice.token, alice.signup);
check("signup + login لمستخدم B", bob.signup.status === 201 && bob.token, bob.signup);
check("بدون توكن يرجع 401", (await api("GET", "/booking/trips")).status === 401);

{
    const temp = await register("refresh");
    const first = await api("POST", "/auth/refresh-token", undefined, temp.refresh);
    check("refresh-token بيرجع توكنز جديدة", first.status === 200 && first.data?.access_token && first.data?.refresh_token, first);
    check("الـ access_token الجديد شغال", (await api("GET", "/user", undefined, first.data?.access_token)).status === 200);
    check("الـ access_token مينفعش يتستخدم كـ refresh", (await api("POST", "/auth/refresh-token", undefined, first.data?.access_token)).status === 401);
    const reused = await api("POST", "/auth/refresh-token", undefined, temp.refresh);
    check("الـ refresh_token القديم بيترفض (reuse)", reused.status === 401, reused);
    const afterReuse = await api("POST", "/auth/refresh-token", undefined, first.data?.refresh_token);
    check("بعد الـ reuse الـ session كلها اتقفلت", afterReuse.status === 401, afterReuse);
}
if (!alice.token || !bob.token) {
    console.log("\nمقدرش أكمل من غير تسجيل دخول. راجع اتصال الداتابيز ورسايل السيرفر.");
    process.exit(1);
}

let admin = null;
if (ADMIN_EMAIL && ADMIN_PASSWORD) {
    const login = await api("POST", "/auth/login", { email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
    admin = login.data?.access_token;
    const profile = admin ? await api("GET", "/user", undefined, admin) : null;
    if (!check("دخول الأدمن (role = 1)", admin && profile?.data?.role === 1, { login: login.status, role: profile?.data?.role })) {
        admin = null;
    }
} else {
    console.log("  [SKIP] مفيش ADMIN_EMAIL / ADMIN_PASSWORD: هيتجرب كل حاجة ماعدا تأكيد الحجز");
}

console.log("\n2) تغطية وسائل النقل");
const coverage = await api("GET", "/booking/transport-types", undefined, alice.token);
check("GET /booking/transport-types", coverage.status === 200, coverage);
const types = coverage.data?.types ?? [];
console.log("\n  النوع       خطوط  مركبات  رحلات قادمة");
for (const t of types) {
    console.log(`  ${t.type.padEnd(10)} ${String(t.routes).padStart(5)} ${String(t.vehicles).padStart(7)} ${String(t.upcomingTrips).padStart(12)}`);
}
console.log("");
for (const t of types) {
    check(`${t.type}: فيه رحلات قادمة للحجز`, t.upcomingTrips > 0, t);
}

console.log("\n2b) المحفظة ووسائل الدفع");
const goodCard = (await api("POST", "/payment/methods", { token: "tok_visa" }, alice.token)).data
    ?? (await api("GET", "/payment/methods", undefined, alice.token)).data?.find((m) => m.provider === "visa" && m.last4 === "4242");
const declinedCard = (await api("POST", "/payment/methods", { token: "tok_visa_declined" }, alice.token)).data
    ?? (await api("GET", "/payment/methods", undefined, alice.token)).data?.find((m) => m.last4 === "0002");
check("حفظ وسيلتي دفع (كارت سليم + كارت بيترفض)", !!goodCard?.id && !!declinedCard?.id);
const topup = await api("POST", "/payment/wallet/topup", { amount: 5000, paymentMethodId: goodCard?.id }, alice.token);
check("شحن المحفظة", topup.status === 201 && Number(topup.data?.wallet?.balance) >= 5000, topup);

const minDeparture = Date.now() + 2 * 3600 * 1000;

for (const t of types.filter((item) => item.sampleRoute?.from && item.sampleRoute?.to && item.upcomingTrips > 0)) {
    console.log(`\n3) حجز على ${t.type}: ${t.sampleRoute.from.name} -> ${t.sampleRoute.to.name}`);

    const search = await api(
        "GET",
        `/booking/trips?from=${t.sampleRoute.from.id}&to=${t.sampleRoute.to.id}&type=${t.type}&limit=50`,
        undefined,
        alice.token
    );
    const trip = search.data?.trips?.find((x) => new Date(x.departureTime).getTime() > minDeparture && x.availableSeats > 0);
    if (!check("بحث الرحلات لقى رحلة متاحة", search.status === 200 && trip, search.data?.total)) continue;

    const created = await api("POST", "/booking", { segments: [{ tripId: trip.id }] }, alice.token);
    const booking = created.data;
    if (!check("إنشاء الحجز (pending + مقعد + مهلة دفع)", created.status === 201 && booking?.status === "pending" && booking.segments?.[0]?.seatNumber >= 1 && booking.expiresAt, created)) continue;
    check(`إجمالي التكلفة = سعر الرحلة (${trip.pricePerSeat})`, booking.totalCost === trip.pricePerSeat, booking.totalCost);

    check("صاحب الحجز يشوفه", (await api("GET", `/booking/${booking.id}`, undefined, alice.token)).status === 200);
    check("راكب تاني مايشوفوش (404)", (await api("GET", `/booking/${booking.id}`, undefined, bob.token)).status === 404);
    check("نفس الراكب مايحجزش نفس الرحلة مرتين (409)", (await api("POST", "/booking", { segments: [{ tripId: trip.id }] }, alice.token)).status === 409);

    const taken = await api("POST", "/booking", { segments: [{ tripId: trip.id, seatNumber: booking.segments[0].seatNumber }] }, bob.token);
    check("المقعد المحجوز مايتحجزش لراكب تاني (409)", taken.status === 409, taken);

    const payUrl = `/payment/bookings/${booking.id}/pay`;
    check("راكب تاني مايقدرش يدفع حجزي (404)", (await api("POST", payUrl, { source: "wallet" }, bob.token)).status === 404);
    const declinedPay = await api("POST", payUrl, { source: "method", paymentMethodId: declinedCard.id }, alice.token);
    check("كارت مرفوض (402) والحجز لسه pending", declinedPay.status === 402 && (await api("GET", `/booking/${booking.id}`, undefined, alice.token)).data?.status === "pending", declinedPay);
    const paid = await api("POST", payUrl, { source: "wallet" }, alice.token);
    const ticket = paid.data?.booking?.segments?.[0]?.ticket;
    check("الدفع من المحفظة: approved + confirmed + تذكرة TKT-...", paid.status === 200 && paid.data?.payment?.status === "approved" && paid.data?.booking?.status === "confirmed" && /^TKT-/.test(ticket?.ticketNumber ?? ""), paid);
    check("دفع تاني مرفوض (409)", (await api("POST", payUrl, { source: "wallet" }, alice.token)).status === 409);

    const history = (await api("GET", `/booking/${booking.id}`, undefined, alice.token)).data?.history ?? [];
    check("سجل الحالات: pending ثم confirmed", history.map((h) => h.toStatus).join() === "pending,confirmed", history);
    const walletBefore = Number((await api("GET", "/payment/wallet", undefined, alice.token)).data?.balance);

    const cancelled = await api("PATCH", `/booking/${booking.id}/cancel`, {}, alice.token);
    check("إلغاء الحجز + تحرير المقعد", cancelled.status === 200 && cancelled.data?.status === "cancelled", cancelled);
    const walletAfter = Number((await api("GET", "/payment/wallet", undefined, alice.token)).data?.balance);
    check("الفلوس رجعت للمحفظة بعد الإلغاء", Math.abs(walletAfter - walletBefore - trip.pricePerSeat) < 0.001, { walletBefore, walletAfter });
}

console.log("\n4) تاريخ الحجوزات");
const mine = await api("GET", "/booking?status=cancelled", undefined, alice.token);
check("قايمة حجوزاتي (مفلترة بالحالة)", mine.status === 200 && mine.data?.bookings?.every((b) => b.status === "cancelled"), mine);

const passed = results.filter((r) => r.pass).length;
console.log(`\n${passed}/${results.length} اختبار نجح`);
if (passed !== results.length) {
    console.log("الاختبارات اللي فشلت متعلّم عليها [FAIL] فوق.");
}
process.exit(passed === results.length ? 0 : 1);
