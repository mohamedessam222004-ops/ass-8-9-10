// اختبار المميزات الجديدة على سيرفر شغال:
//   الـ chatbot (عاوز اروح العتبة -> اقتراحات -> اختيار -> حجز -> دفع -> QR) + الأماكن المفضلة + التقييمات
//   + تقارير الأدمن + كشف التلاعب + أجهزة المسح والتحقق أوفلاين
// محتاج السيرفر (npm run start:dev) وخدمة الـ AI (npm run ai:start) شغالين.
// تشغيل:  npm run test:features
import { adminLogin } from "./lib/admin-login.mjs";
import crypto from "node:crypto";
import { completeProfile } from "./test-profile.mjs";
import fs from "node:fs";
import pg from "pg";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const env = fs.existsSync(".env.development")
    ? Object.fromEntries(fs.readFileSync(".env.development", "utf8").split(/\r?\n/).filter((l) => /^\w+\s*=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]))
    : {};
const DB = process.env.db_uri ?? env.db_uri;
if (!DB) { console.log("set db_uri"); process.exit(1); }

let pass = 0, total = 0;
const ok = (n, c, x) => {
    total++;
    if (c) pass++;
    console.log(`  ${c ? "[OK]  " : "[FAIL]"} ${n}`);
    if (!c && x !== undefined) console.log("        ->", JSON.stringify(x).slice(0, 700));
    return Boolean(c);
};
const api = async (m, p, b, t, headers = {}) => {
    const r = await fetch(B + p, { method: m, headers: { "content-type": "application/json", ...(t && { authorization: "Bearer " + t }), ...headers }, body: b && JSON.stringify(b) });
    const j = await r.json().catch(() => null);
    return { s: r.status, d: j?.data, j };
};
const db = new pg.Client({ connectionString: DB });
await db.connect();

const make = async (n) => {
    const email = `${n}${Date.now()}${Math.floor(Math.random() * 1e4)}@feat.com`;
    await api("POST", "/auth/signup", { email, password: "Pass12345", username: `User${n} Feat`, phone: "01000000000" });
    const token = (await api("POST", "/auth/login", { email, password: "Pass12345" })).d?.access_token;
    if (token) await completeProfile(B, token);
    return { email, token };
};
const a = await make("a"), b = await make("b"), adm = await make("adm");
await db.query("UPDATE users SET role = 1 WHERE email = $1", [adm.email]);
// الأدمن بيدخل من admin-api بالباسورد + كود الموبايل (TOTP)
adm.token = (await adminLogin(adm.email, "Pass12345")).access_token;
const card = await api("POST", "/payment/methods", { token: "tok_visa" }, a.token);
await api("POST", "/payment/wallet/topup", { amount: 3000, paymentMethodId: card.d?.id }, a.token);

const chat = (text, extra = {}, t = a.token) => api("POST", "/chat/message", { text, ...extra }, t);
const say = (label, r) => console.log(`        ${label}: [${r.d?.reply?.intent}] ${String(r.d?.reply?.text ?? r.j?.error_message).split("\n")[0].slice(0, 110)}`);

// ================================================================ 1) chatbot
console.log("\n1) chatbot: عاوز اروح العتبة -> اقتراحات -> احجز -> ادفع");
let r = await chat("عاوز اروح العتبة");
say("user: عاوز اروح العتبة", r);
const conv = r.d?.conversationId;
ok("بيسأل المستخدم هو فين", r.s === 200 && r.d.reply.intent === "ask_origin", r.j);
r = await chat("من حلوان", { conversationId: conv });
say("user: من حلوان", r);
ok("بيرجع أكتر من اقتراح", r.d?.reply?.intent === "trip_options" && r.d.reply.data.options.length >= 2, r.j);
ok("كل اقتراح فيه سعر ووقت ومقاطع", r.d?.reply?.data?.options?.every((o) => o.totalPrice > 0 && o.legs.length && o.departureTime));
const firstPrice = r.d?.reply?.data?.options?.[0]?.totalPrice;
r = await chat("احجز 1", { conversationId: conv });
say("user: احجز 1", r);
ok("الحجز اتعمل ومستني الدفع", r.d?.reply?.intent === "booking_created" && r.d.reply.data.booking.status === "pending", r.j);
const chatBookingId = r.d?.reply?.data?.booking?.id;
ok("سعر الحجز = سعر الاقتراح", r.d?.reply?.data?.booking?.totalCost === firstPrice, { firstPrice, booked: r.d?.reply?.data?.booking?.totalCost });
r = await chat("ادفع من المحفظة", { conversationId: conv });
say("user: ادفع من المحفظة", r);
ok("الدفع نجح وبيرجع QR واحد للرحلة", r.d?.reply?.intent === "ticket" && /#ITS3\./.test(r.d.reply.data.pass?.qr?.payload ?? ""), r.j);
const passPayload = r.d?.reply?.data?.pass?.qr?.payload;
ok("الحجز بقى confirmed", (await api("GET", `/booking/${chatBookingId}`, null, a.token)).d?.status === "confirmed");

console.log("\n   بالموقع + اختيار ودفع في رسالة واحدة");
r = await chat("انا عاوز اروح الجيزة", { location: { lat: 30.0444, lng: 31.2357 } });
say("user: انا عاوز اروح الجيزة (+location)", r);
const conv2 = r.d?.conversationId;
ok("استخدم موقع المستخدم كبداية", r.d?.reply?.intent === "trip_options", r.j);
r = await chat("عاوز ارخص حاجة", { conversationId: conv2 });
say("user: عاوز ارخص حاجة", r);
ok("عدّل البحث على الأرخص", r.d?.reply?.intent === "trip_options", r.j);
const opts2 = r.d?.reply?.data?.options ?? [];
r = await chat(`احجز ${opts2.length >= 2 ? "التاني" : "الاول"} وادفع من المحفظة`, { conversationId: conv2 });
say("user: احجز التاني وادفع من المحفظة", r);
ok("حجز ودفع في خطوة واحدة", r.d?.reply?.intent === "ticket" && r.d.reply.data.pass?.legs?.length >= 1, r.j);
const bookingToCancel = r.d?.reply?.data?.bookingId;

console.log("\n   الإنجليزي + الوقت");
r = await chat("I want to go to Attaba from Helwan tomorrow at 8 am");
say("user (en)", r);
const dep = r.d?.reply?.data?.options?.[0]?.departureTime;
const cairoHour = dep && Number(new Date(dep).toLocaleTimeString("en-GB", { timeZone: "Africa/Cairo", hour: "2-digit" }));
ok("فهم بكرة الساعة 8 الصبح", r.d?.reply?.intent === "trip_options" && new Date(dep) - Date.now() > 6 * 3600e3 && cairoHour >= 8 && cairoHour <= 9, { dep, cairoHour });
ok("الرد بالإنجليزي", /Your best route/.test(r.d?.reply?.text ?? ""));

console.log("\n   أخطاء كتابة + المفضلة + الأزرار");
r = await chat("عاوز اروح العتبا من حلوان");
say("user: العتبا (غلط إملائي)", r);
ok("صحح اسم المحطة", r.d?.reply?.intent === "trip_options", r.j);
const fav = await api("POST", "/user/favorites", { label: "البيت", stationId: (await api("GET", "/journey/places?q=helwan", null, a.token)).d.places[0].stationIds[0] }, a.token);
ok("حفظ مكان مفضل", fav.s === 201 && fav.d?.label === "البيت", fav.j);
r = await chat("من البيت للعتبة");
say("user: من البيت للعتبة", r);
ok("استخدم المكان المفضل كبداية", r.d?.reply?.intent === "trip_options", r.j);
const conv3 = r.d?.conversationId;
r = await api("POST", "/chat/message", { conversationId: conv3, action: { type: "choose", option: 1 } }, a.token);
ok("اختيار بزرار (action)", r.d?.reply?.intent === "booking_created", r.j);
r = await api("POST", "/chat/message", { conversationId: conv3, action: { type: "pay", source: "wallet" } }, a.token);
ok("دفع بزرار (action)", r.d?.reply?.intent === "ticket", r.j);

console.log("\n   رصيد / حجوزات / تذكرة / إلغاء");
ok("رصيدي كام", (await chat("رصيدي كام؟")).d?.reply?.intent === "balance");
ok("حجوزاتي", (await chat("حجوزاتي")).d?.reply?.intent === "bookings");
ok("تذكرتي", (await chat("فين تذكرتي", { conversationId: conv2 })).d?.reply?.intent === "ticket");
r = await chat("الغي الحجز", { conversationId: conv2 });
ok("الإلغاء بيطلب تأكيد", r.d?.reply?.intent === "confirm_cancel" && r.d.reply.data.bookingId === bookingToCancel, r.j);
r = await chat("ايوه", { conversationId: conv2 });
ok("رحلة قربت بس الراكب ما دخلش البوابة: الإلغاء مسموح (القاعدة الجديدة: مفيش حد وقت)", r.d?.reply?.intent === "cancelled", r.j);
r = await chat("عاوز اروح الجيزة من حلوان بكرة الساعة 10 الصبح");
const conv4 = r.d?.conversationId;
r = await chat("احجز 1 وادفع من المحفظة", { conversationId: conv4 });
const tomorrowBooking = r.d?.reply?.data?.bookingId;
const walletBefore = Number((await api("GET", "/payment/wallet", null, a.token)).d?.balance);
await chat("الغي الحجز", { conversationId: conv4 });
r = await chat("ايوه", { conversationId: conv4 });
const walletAfter = Number((await api("GET", "/payment/wallet", null, a.token)).d?.balance);
ok("إلغاء رحلة بكرة + الفلوس رجعت المحفظة", r.d?.reply?.intent === "cancelled" && (await api("GET", `/booking/${tomorrowBooking}`, null, a.token)).d?.status === "cancelled" && walletAfter > walletBefore, { reply: r.d?.reply?.text, walletBefore, walletAfter });
ok("رسالة مش مفهومة أو دردشة", /^(unknown|smalltalk)/.test((await chat("ازيك يا عم")).d?.reply?.intent ?? ""));
ok("تحية", (await chat("السلام عليكم")).d?.reply?.intent === "greeting");
ok("سؤال شائع (الاسترجاع)", (await chat("ازاي الاسترجاع بيتم؟")).d?.reply?.intent === "faq_refund");
ok("محادثة يوزر تاني مش متاحة", (await api("GET", `/chat/conversations/${conv}`, null, b.token)).s === 404);
const history = await api("GET", `/chat/conversations/${conv}`, null, a.token);
ok("سجل المحادثة محفوظ", history.d?.messages?.length >= 8, history.d?.messages?.length);
const fb = await api("POST", `/chat/conversations/${conv}/feedback`, { rating: 5, comment: "ممتاز" }, a.token);
ok("تقييم الـ chatbot", fb.s === 201);
ok("رسالة فاضية مرفوضة (400)", (await api("POST", "/chat/message", { text: "" }, a.token)).s === 400);

// ================================================================ 2) favorites
console.log("\n2) الأماكن المفضلة");
ok("نفس الاسم مرتين (409)", (await api("POST", "/user/favorites", { label: "البيت", lat: 30.05, lng: 31.24 }, a.token)).s === 409);
ok("نقطة برا مصر (400)", (await api("POST", "/user/favorites", { label: "x", lat: 48.85, lng: 2.35 }, a.token)).s === 400);
const work = await api("POST", "/user/favorites", { label: "الشغل", lat: 30.0626, lng: 31.2497 }, a.token);
ok("مكان بالإحداثيات", work.s === 201, work.j);
ok("تعديل", (await api("PATCH", `/user/favorites/${work.d?.id}`, { label: "المكتب" }, a.token)).d?.label === "المكتب");
ok("يوزر تاني مايقدرش يمسحه (404)", (await api("DELETE", `/user/favorites/${work.d?.id}`, null, b.token)).s === 404);
ok("مسح", (await api("DELETE", `/user/favorites/${work.d?.id}`, null, a.token)).d?.deleted === true);
ok("القايمة", (await api("GET", "/user/favorites", null, a.token)).d?.favorites?.length === 1);

// ================================================================ 3) reviews
console.log("\n3) تقييم الرحلة");
ok("مينفعش تقيّم قبل ما الرحلة تخلص (409)", (await api("POST", `/booking/${chatBookingId}/review`, { rating: 5 }, a.token)).s === 409);
await db.query("UPDATE bookings SET status = 'completed' WHERE id = $1", [chatBookingId]);
ok("تقييم غلط (400)", (await api("POST", `/booking/${chatBookingId}/review`, { rating: 9 }, a.token)).s === 400);
const rev = await api("POST", `/booking/${chatBookingId}/review`, { rating: 4, comment: "رحلة كويسة" }, a.token);
ok("تقييم الرحلة", rev.s === 201 && rev.d?.rating === 4, rev.j);
ok("تقييم مرتين (409)", (await api("POST", `/booking/${chatBookingId}/review`, { rating: 3 }, a.token)).s === 409);
ok("يوزر تاني مايقيّمش حجزي (404)", (await api("POST", `/booking/${chatBookingId}/review`, { rating: 1 }, b.token)).s === 404);
ok("تقييماتي", (await api("GET", "/booking/reviews/mine", null, a.token)).d?.reviews?.length === 1);
const adminReviews = await api("GET", "/admin/reviews", null, adm.token);
ok("الأدمن يشوف التقييمات + الملخص", adminReviews.s === 200 && adminReviews.d.summary.count >= 1, adminReviews.j);

// ================================================================ 4) reports
console.log("\n4) تقارير الأدمن");
ok("مستخدم عادي مايشوفش التقارير (403)", (await api("GET", "/admin/reports/overview", null, a.token)).s === 403);
const ov = await api("GET", "/admin/reports/overview", null, adm.token);
ok("overview", ov.s === 200 && ov.d.bookings.total >= 3 && ov.d.revenue.gross > 0 && ov.d.users.total >= 3, ov.j);
const daily = await api("GET", "/admin/reports/daily?from=" + new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10), null, adm.token);
ok("daily (7 أيام)", daily.s === 200 && daily.d.days.length >= 7 && daily.d.days.some((d) => d.bookings > 0), daily.j);
const routes = await api("GET", "/admin/reports/routes", null, adm.token);
ok("الخطوط الأكتر استخداماً", routes.s === 200 && routes.d.routes.length > 0, routes.j);
const stations = await api("GET", "/admin/reports/stations", null, adm.token);
ok("المحطات + ساعات الذروة", stations.s === 200 && stations.d.topBoarding.length > 0 && stations.d.boardingByHour.length === 24, stations.j);
ok("تقرير المسح", (await api("GET", "/admin/reports/scans", null, adm.token)).s === 200);
ok("تقرير الـ chatbot", (await api("GET", "/admin/reports/chatbot", null, adm.token)).d?.conversations >= 3);
ok("تاريخ غلط (400)", (await api("GET", "/admin/reports/overview?from=abc", null, adm.token)).s === 400);

// ================================================================ 5) fraud
console.log("\n5) كشف التلاعب");
const f = await make("fraud");
for (const tok of ["tok_visa", "tok_mastercard", "tok_meeza", "tok_vodafone_cash", "tok_orange_cash"]) await api("POST", "/payment/methods", { token: tok }, f.token);
const fraudUserId = (await db.query("SELECT id FROM users WHERE email = $1", [f.email])).rows[0].id;
const scanRun = await api("POST", "/admin/fraud/scan", null, adm.token);
ok("تشغيل الكشف", scanRun.s === 200, scanRun.j);
let flags = await api("GET", `/admin/fraud/flags?userId=${fraudUserId}`, null, adm.token);
const cardFlag = flags.d?.flags?.find((x) => x.rule === "card_testing");
ok("علامة card_testing لليوزر اللي ضاف كروت كتير", cardFlag && cardFlag.severity === "high", flags.j);
const again = await api("POST", "/admin/fraud/scan", null, adm.token);
ok("مفيش تكرار لنفس العلامة", (await api("GET", `/admin/fraud/flags?userId=${fraudUserId}`, null, adm.token)).d?.flags?.length === flags.d.flags.length, again.j);
ok("ملخص المخاطر لليوزر", (await api("GET", `/admin/fraud/users/${fraudUserId}`, null, adm.token)).d?.riskScore >= 75);
const action = await api("PATCH", `/admin/fraud/flags/${cardFlag?.id}`, { status: "actioned", note: "card testing", deactivateUser: true }, adm.token);
ok("الأدمن وقف الحساب من العلامة", action.s === 200 && action.d?.user?.isActive === false, action.j);
ok("الحساب الموقوف مايقدرش يدخل", (await api("GET", "/user", null, f.token)).s >= 400);
ok("قواعد الكشف", (await api("GET", "/admin/fraud/rules", null, adm.token)).d?.rules?.length >= 7);

// ================================================================ 6) scanners + offline
console.log("\n6) أجهزة المسح والتحقق أوفلاين");
const dev = await api("POST", "/admin/scanners", { name: "Helwan gate 1", gate: "both" }, adm.token);
ok("تسجيل جهاز + مفتاح", dev.s === 201 && dev.d?.apiKey, dev.j);
const key = { "x-scanner-key": dev.d?.apiKey };
ok("مفتاح غلط مرفوض (401)", (await api("GET", "/scanner/me", null, null, { "x-scanner-key": "x.y" })).s === 401);
ok("الجهاز بيتعرف بمفتاحه", (await api("GET", "/scanner/me", null, null, key)).d?.name === "Helwan gate 1");

// حجز جديد عشان الـ pass يبقى صالح دلوقتي
r = await chat("عاوز اروح العتبة من حلوان");
r = await chat("احجز 1 وادفع من المحفظة", { conversationId: r.d?.conversationId });
const offlinePayload = r.d?.reply?.data?.pass?.qr?.payload;
ok("حجز للاختبار الأوفلاين", /#ITS3\./.test(offlinePayload ?? ""), r.j);

const bundle = await api("GET", "/scanner/offline-bundle", null, null, key);
const pk = (await api("GET", "/scanner/public-key")).d?.publicKey;
const validSig = bundle.d && crypto.verify(null, Buffer.from(bundle.d.content), crypto.createPublicKey(pk), Buffer.from(bundle.d.signature, "base64"));
ok("الـ bundle موقّع والتوقيع سليم (Ed25519)", validSig, bundle.j);
const content = bundle.d ? JSON.parse(bundle.d.content) : { entries: [] };
// الجهاز بيعمل hash للجزء من ITS3. لآخره (التوكن المتشفّر)
const gateToken = (offlinePayload ?? "").slice((offlinePayload ?? "").indexOf("ITS3."));
const hash = crypto.createHash("sha256").update(gateToken).digest("hex");
ok("الـ QR موجود في الـ bundle كـ hash", content.entries.some((e) => e.qrHash === hash));
ok("الـ bundle مفيهوش QR نفسه", !bundle.d?.content.includes(gateToken || "@@"));
const tampered = bundle.d && crypto.verify(null, Buffer.from(bundle.d.content.replace("journey_pass", "journey_pasX")), crypto.createPublicKey(pk), Buffer.from(bundle.d.signature, "base64"));
ok("أي تعديل في الـ bundle بيبوّظ التوقيع", tampered === false);

const s1 = crypto.randomUUID();
const at = new Date(Date.now() - 60000).toISOString();
let sync = await api("POST", "/scanner/sync", { scans: [{ id: s1, payload: offlinePayload, gate: "entry", scannedAt: at, offlineResult: "accepted" }] }, null, key);
ok("مزامنة دخول أوفلاين اتقبلت", sync.d?.accepted === 1, sync.j);
sync = await api("POST", "/scanner/sync", { scans: [{ id: s1, payload: offlinePayload, gate: "entry", scannedAt: at, offlineResult: "accepted" }] }, null, key);
ok("نفس الدفعة مرتين مابتتنفذش تاني", sync.d?.results?.[0]?.duplicate === true && sync.d.conflicts === 0, sync.j);
sync = await api("POST", "/scanner/sync", { scans: [{ id: crypto.randomUUID(), payload: offlinePayload, gate: "entry", scannedAt: new Date().toISOString(), offlineResult: "accepted" }] }, null, key);
ok("نفس الـ QR اتقبل أوفلاين في جهاز تاني = تعارض", sync.d?.conflicts === 1 && sync.d.results[0].reason === "already_inside", sync.j);
flags = await api("GET", "/admin/fraud/flags?rule=offline_conflict", null, adm.token);
ok("علامة offline_conflict للأدمن", flags.d?.flags?.some((x) => x.details?.deviceId === dev.d?.device?.id), flags.j);
const online = await api("POST", "/scanner/scan", { payload: offlinePayload, gate: "exit" }, null, key);
ok("مسح أونلاين من الجهاز (خروج)", online.s === 200 && online.d?.result === "accepted" && online.d.open === true, online.j);
ok("الجهاز يقبل التوكن لوحده من غير اللينك", (await api("POST", "/scanner/scan", { payload: gateToken, gate: "entry" }, null, key)).s !== 400);
const revoked = await api("GET", "/scanner/revoked?since=" + encodeURIComponent(new Date(Date.now() - 3600e3).toISOString()), null, null, key);
ok("قايمة الحجوزات الملغية للأجهزة", revoked.s === 200 && Array.isArray(revoked.d?.revoked) && revoked.d.checkedAt, revoked.j);
ok("since غلط مرفوض (400)", (await api("GET", "/scanner/revoked?since=nope", null, null, key)).s === 400);
ok("وقت في المستقبل مرفوض (400)", (await api("POST", "/scanner/sync", { scans: [{ id: crypto.randomUUID(), payload: offlinePayload, gate: "entry", scannedAt: new Date(Date.now() + 3600e3).toISOString() }] }, null, key)).s === 400);
await api("PATCH", `/admin/scanners/${dev.d?.device?.id}`, { isActive: false }, adm.token);
ok("جهاز موقوف مرفوض (401)", (await api("GET", "/scanner/me", null, null, key)).s === 401);

await db.end();
console.log(`\n${pass}/${total} passed`);
process.exit(pass === total ? 0 : 1);
