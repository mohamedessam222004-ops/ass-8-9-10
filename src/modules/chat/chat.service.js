import { sequelize } from "../../db/connection.db.js";
import { chatconversationmodel, chatfeedbackmodel, chatmessagemodel, favoritelocationmodel } from "../../db/model/index.js";
import { BadRequestExeption, NotfoundExeption } from "../../common/exceptions/error.exceptions.js";
import { isUuid } from "../../common/utils/validators.js";
import { BOOKING_HOLD_MINUTES, JOURNEY_WALK_SPEED_M_MIN } from "../config.js";
import { haversine, loadNetwork } from "../journey/network.js";
import { lineNames, recommendJourneys } from "../journey/ai.service.js";
import { bookJourney, searchJourneys } from "../journey/journey.service.js";
import { getPassByBooking, listMyPasses } from "../journey/pass.service.js";
import { payBooking } from "../payment/payment.service.js";
import { getWallet } from "../payment/wallet.service.js";
import { listPaymentMethods } from "../payment/paymentMethod.service.js";
import { cancelBooking, listBookings } from "../booking/booking.service.js";
import { favoriteAsPlace } from "../user/favorite.service.js";
import { aiEnabled, respondWithAgent } from "./chat.ai.js";
import { helpTopic } from "./chat.knowledge.js";
import { geocode, reverseGeocode } from "./geocoder.js";
import { conversationalFallback, greetingReply, smallTalk } from "./chat.smalltalk.js";
import {
    assignPlaces,
    detectIntents,
    extractChoice,
    extractPaymentSource,
    extractPlaces,
    extractPreferences,
    extractTime,
    isArabic,
    normalize,
    preferencesForAi
} from "./chat.nlu.js";

// =====================================================================
// الـ chatbot (المساعد): المستخدم بيكتب "عاوز اروح العتبة" -> الـ bot بيفهم المكان والوقت والتفضيلات،
// بياخد مكان المستخدم (location من الموبايل أو "من ..." أو مكان مفضل)، بيجيب ترشيحات الـ AI،
// المستخدم بيختار رقم -> الحجز (كل مقاطع الرحلة مرة واحدة) -> الدفع (محفظة/كارت) -> QR واحد للرحلة.
// كل حاجة بتتحفظ في المحادثة (state) عشان الرسالة الجاية تكمّل عليها.
// ممكن الواجهة تبعت action بدل text لأزرار ثابتة: { type: "choose", option: 2, pay: "wallet" } ...
// =====================================================================

const MIN = 60000;
const MAX_TEXT = 500;
const LOCATION_TTL_MS = 30 * MIN;
const MAX_OPTIONS = 5;
const TZ = "Africa/Cairo";

const tr = (lang, ar, en) => (lang === "en" ? en : ar);
const money = (lang, n) => tr(lang, `${n} جنيه`, `EGP ${n}`);
const clock = (d) => new Date(d).toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const dayKey = (d) => new Date(d).toLocaleDateString("en-CA", { timeZone: TZ });
const when = (lang, d) => {
    const today = dayKey(new Date());
    const tomorrow = dayKey(new Date(Date.now() + 24 * 3600e3));
    const k = dayKey(d);
    const prefix = k === today ? "" : k === tomorrow ? tr(lang, "بكرة ", "tomorrow ") : `${k} `;
    return `${prefix}${clock(d)}`;
};

const MODE_AR = { metro: "مترو", monorail: "مونوريل", lrt: "القطار الخفيف", brt: "الأتوبيس الترددي", hsr: "القطار السريع", enr: "قطار", train: "قطار" };
const BADGE = {
    recommended: ["الأنسب", "recommended"],
    fastest: ["الأسرع", "fastest"],
    cheapest: ["الأرخص", "cheapest"],
    fewest_transfers: ["أقل تحويلات", "fewest transfers"],
    best_balanced: ["الأكثر توازناً", "best balanced"]
};
const badgeText = (lang, labels = []) => labels.filter((l) => BADGE[l]).map((l) => BADGE[l][lang === "en" ? 1 : 0]).join(" · ");

// الخطأ المتوقع من أي service (400/402/404/409) بيتحول لرد عادي من الـ bot بدل ما الطلب كله يفشل
const attempt = async (fn) => {
    try {
        return { ok: true, value: await fn() };
    } catch (error) {
        const status = error.cause?.status;
        if (!status || status >= 500 && status !== 502 && status !== 503) throw error;
        const { status: _s, isses, ...rest } = error.cause;
        return { ok: false, status, message: error.message, details: { ...rest, ...(isses ?? {}) } };
    }
};

// ---------------------------------------------------------------- عرض الأماكن والاقتراحات
const stationNames = (network) => {
    if (network._chatNames) return network._chatNames;
    const map = new Map();
    for (const s of network.stations.values()) if (!map.has(s.name)) map.set(s.name, s.nameAr || s.name);
    network._chatNames = map;
    return map;
};

const placeLabel = (lang, network, place) => {
    if (!place) return "";
    if (place.kind === "here") return tr(lang, "مكانك الحالي", "your location");
    if (place.kind === "favorite" || place.kind === "point") return place.name;
    return lang === "en" ? place.name : stationNames(network).get(place.name) ?? place.name;
};

const legName = (lang, leg) => (lang === "en" ? leg.name : leg.nameAr || leg.name);

// خطوات الرحلة زي تطبيق الخرايط: امشي لمحطة كذا، اركب الخط الفلاني اتجاه كذا، انزل في كذا، غيّر، ...
const stepName = (lang, p) => (p ? (lang === "en" ? p.name : p.nameAr || p.name) : "");
const distText = (lang, m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} ${tr(lang, "كم", "km")}` : `${Math.max(10, Math.round(m / 10) * 10)} ${tr(lang, "متر", "m")}`);
// العدد بالعربي: دقيقة واحدة، دقيقتين، 3 دقايق، 11 دقيقة
const arCount = (n, [one, two, few, many]) => (n === 1 ? one : n === 2 ? two : n >= 3 && n <= 10 ? `${n} ${few}` : `${n} ${many}`);
const minutesText = (lang, n) => (lang === "en" ? `${n} min` : arCount(n, ["دقيقة", "دقيقتين", "دقايق", "دقيقة"]));
const stopsText = (lang, n) => (lang === "en" ? `${n} stop${n === 1 ? "" : "s"}` : arCount(n, ["محطة واحدة", "محطتين", "محطات", "محطة"]));
const lineText = (lang, s) => s.lineName?.[lang === "en" ? "en" : "ar"] ?? s.line ?? "";
const directionLines = (lang, d) => d.steps.map((s) => {
    const b = tr(lang, "•", "-");
    if (s.type === "arrive") return `   ${b} ${clock(s.at)}  ${tr(lang, `توصل ${stepName(lang, s.to)}`, `arrive at ${stepName(lang, s.to)}`)}`;
    const at = `   ${b} ${clock(s.startAt)}  `;
    const took = s.minutes ? ` (${minutesText(lang, s.minutes)}${s.meters ? tr(lang, "، ", ", ") + distText(lang, s.meters) : ""}` : "";
    if (s.type === "walk" || s.type === "road") {
        const where = s.toStation ? tr(lang, `محطة ${stepName(lang, s.to)}`, `${stepName(lang, s.to)} station`) : stepName(lang, s.to);
        const how = s.type === "walk" ? tr(lang, `امشي لحد ${where}`, `walk to ${where}`) : tr(lang, `اركب تاكسي أو ميكروباص لحد ${where}`, `take a taxi or microbus to ${where}`);
        const fare = s.type === "road" && s.fareEstimate ? tr(lang, `، حوالي ${Math.round(s.fareEstimate)} جنيه تقديري`, `, about EGP ${Math.round(s.fareEstimate)} estimated`) : "";
        return `${at}${how}${took}${took ? fare + ")" : ""}`;
    }
    if (s.type === "transfer") {
        const same = stepName(lang, s.from) === stepName(lang, s.to);
        const what = same
            ? tr(lang, `غيّر الخط في ${stepName(lang, s.from)}`, `change lines at ${stepName(lang, s.from)}`)
            : tr(lang, `امشي من ${stepName(lang, s.from)} لحد ${stepName(lang, s.to)} عشان تغيّر`, `walk from ${stepName(lang, s.from)} to ${stepName(lang, s.to)} to change`);
        return `${at}${what}${took}${took ? ")" : ""}`;
    }
    const mode = lang === "en" ? s.mode : MODE_AR[s.mode] ?? s.mode;
    const toward = s.toward ? tr(lang, ` اتجاه ${stepName(lang, s.toward)}`, ` toward ${stepName(lang, s.toward)}`) : "";
    return `${at}${tr(lang,
        `اركب ${mode} ${lineText(lang, s)}${toward} من ${stepName(lang, s.board)}، ${stopsText(lang, s.stops)}، وانزل في ${stepName(lang, s.alight)} الساعة ${clock(s.endAt)}`,
        `take the ${mode} ${lineText(lang, s)}${toward} from ${stepName(lang, s.board)}, ride ${stopsText(lang, s.stops)}, get off at ${stepName(lang, s.alight)} at ${clock(s.endAt)}`)}`;
});

// "مترو الخط الأول لحد السادات ← مترو الخط التاني لحد جامعة القاهرة" (one line per alternative)
const routeLine = (lang, o, network) => {
    const rides = o.directions?.steps?.filter((st) => st.type === "ride" || st.type === "road");
    const arrow = tr(lang, " ← ", " → ");
    if (rides?.length) {
        return rides.map((st) => (st.type === "road"
            ? tr(lang, `تاكسي/ميكروباص لحد ${stepName(lang, st.to)}`, `taxi/microbus to ${stepName(lang, st.to)}`)
            : tr(lang,
                `${MODE_AR[st.mode] ?? st.mode} ${lineText(lang, st)} لحد ${stepName(lang, st.alight)}`,
                `${st.mode} ${lineText(lang, st)} to ${stepName(lang, st.alight)}`))).join(arrow);
    }
    return (o.legs ?? []).map((l) => tr(lang, `${MODE_AR[l.transportType] ?? l.transportType} لحد ${legName(lang, l.to)}`, `${l.transportType} to ${legName(lang, l.to)}`)).join(arrow);
};
const transfersText = (lang, n) => (n === 0 ? tr(lang, "من غير تحويل", "no transfers") : tr(lang, n === 1 ? "تحويلة واحدة" : `${n} تحويلات`, `${n} transfer${n > 1 ? "s" : ""}`));
const bestRouteText = (lang, o, network) => {
    const d = o.directions;
    const minutes = d?.totalMinutes ?? o.totalMinutes ?? Math.round(o.ai?.estimatedMinutes ?? 0);
    const arrive = d?.arriveAt ?? o.arrivalTime;
    const head = tr(lang,
        `✅ أحسن طريق ليك: ${minutesText(lang, minutes)}، ${money(lang, o.totalPrice)}، ${transfersText(lang, o.transfers)}، وتوصل الساعة ${clock(arrive)}.`,
        `✅ Your best route: ${minutes} min, ${money(lang, o.totalPrice)}, ${transfersText(lang, o.transfers)}, arriving at ${clock(arrive)}.`);
    const steps = d?.steps?.length ? directionLines(lang, d) : describeOption(lang, o, 1, network).split("\n").slice(1);
    return [head, ...steps].join("\n");
};

const describeOption = (lang, o, n, network) => {
    const badges = badgeText(lang, o.labels);
    const minutes = o.totalMinutes ?? Math.round(o.ai?.estimatedMinutes ?? 0);
    const transfers = o.transfers === 0
        ? tr(lang, "من غير تحويل", "no transfers")
        : tr(lang, o.transfers === 1 ? "تحويلة واحدة" : `${o.transfers} تحويلات`, `${o.transfers} transfer${o.transfers > 1 ? "s" : ""}`);
    const head = `${n}) ${badges ? `[${badges}] ` : ""}${money(lang, o.totalPrice)} - ${minutes} ${tr(lang, "دقيقة", "min")} - ${transfers}`;
    const legs = o.legs.map((l) => {
        const mode = lang === "en" ? l.transportType : MODE_AR[l.transportType] ?? l.transportType;
        return `   ${tr(lang, "•", "-")} ${mode} (${l.line}): ${legName(lang, l.from)} ${tr(lang, "←", "->")} ${legName(lang, l.to)}`;
    });
    if (o.directions?.steps?.length) {
        const d = o.directions;
        const top = `${n}) ${badges ? `[${badges}] ` : ""}${money(lang, o.totalPrice)} - ${d.totalMinutes} ${tr(lang, "دقيقة", "min")} - ${o.transfers === 0 ? tr(lang, "من غير تحويل", "no transfers") : tr(lang, o.transfers === 1 ? "تحويلة واحدة" : `${o.transfers} تحويلات`, `${o.transfers} transfer${o.transfers > 1 ? "s" : ""}`)}`;
        return [top, ...directionLines(lang, d)].join("\n");
    }
    const times = `   ${tr(lang, "تحرك", "leave")} ${when(lang, o.departureTime)} ${tr(lang, "وتوصل", "arrive")} ${when(lang, o.arrivalTime)}`;
    const access = (o.ai?.legs ?? []).filter((l) => l.kind === "access" || l.kind === "walk");
    const nameOf = (x) => (lang === "en" || !network ? x : stationNames(network).get(x) ?? x);
    const first = access.filter((l) => l.to).map((l) => accessLine(lang, l, true, nameOf));
    const last = access.filter((l) => l.from).map((l) => accessLine(lang, l, false, nameOf));
    return [head, ...first, ...legs, ...last, times].join("\n");
};

// أول/آخر جزء من الرحلة (برة شبكة المترو والقطارات): مشي، أو ميكروباص/تاكسي لو بعيد
const accessLine = (lang, l, toStation, nameOf = (x) => x) => {
    const station = String(nameOf(toStation ? l.to : l.from) ?? "").replace(/^(محطة|محطه)\s+/, "").replace(/\s+Station$/i, "");
    const mins = Math.max(1, Math.round(l.minutes ?? 0));
    if (l.kind === "walk") {
        return toStation
            ? `   ${tr(lang, "•", "-")} ${tr(lang, `امشي ${mins} دقيقة لحد محطة ${station}`, `walk ${mins} min to ${station} station`)}`
            : `   ${tr(lang, "•", "-")} ${tr(lang, `انزل محطة ${station} وامشي ${mins} دقيقة`, `get off at ${station} and walk ${mins} min`)}`;
    }
    const km = Math.round((l.distance_km ?? 0) * 10) / 10;
    const fare = Math.round(l.fare_egp ?? 0);
    const ride = tr(lang, `ميكروباص أو تاكسي (حوالي ${km} كم، ${mins} دقيقة${fare ? `، تاكسي تقريباً ${fare} جنيه` : ""})`, `microbus or taxi (about ${km} km, ${mins} min${fare ? `, taxi roughly EGP ${fare}` : ""})`);
    return toStation
        ? `   ${tr(lang, "•", "-")} ${tr(lang, `اركب ${ride} لحد محطة ${station}`, `take a ${ride} to ${station} station`)}`
        : `   ${tr(lang, "•", "-")} ${tr(lang, `من محطة ${station} اركب ${ride} لحد مكانك`, `from ${station} take a ${ride} to your destination`)}`;
};

const optionSummary = (o, n) => ({
    option: n,
    totalPrice: o.totalPrice,
    totalMinutes: o.totalMinutes ?? Math.round(o.ai?.estimatedMinutes ?? 0),
    transfers: o.transfers,
    labels: o.labels ?? [],
    departureTime: o.departureTime,
    arrivalTime: o.arrivalTime,
    explanation: o.ai?.explanation,
    access: (o.ai?.legs ?? []).filter((l) => l.kind === "access" || l.kind === "walk").map((l) => ({
        kind: l.kind, mode: l.mode, minutes: l.minutes, distanceKm: l.distance_km, fareEstimate: l.fare_egp,
        ...(l.to && { toStation: l.to }), ...(l.from && { fromStation: l.from })
    })),
    accessFareEstimate: o.accessFareEstimate,
    directions: o.directions,
    legs: o.legs.map((l) => ({
        transportType: l.transportType,
        line: l.line,
        from: l.from,
        to: l.to,
        departureTime: l.departureTime,
        arrivalTime: l.arrivalTime,
        price: l.price
    }))
});

// ---------------------------------------------------------------- مدخلات البحث
const placeInput = (ctx, place) => {
    if (!place) return null;
    if (place.kind === "here") return ctx.location ? { lat: ctx.location.lat, lng: ctx.location.lng } : null;
    if (place.kind === "favorite") return favoriteAsPlace(place.favorite);
    if (place.kind === "point") return { lat: place.lat, lng: place.lng, ...(place.name && { name: place.name }) };
    return place.name;
};

const serializePlace = (p) => (p ? { kind: p.kind, name: p.name, ...(p.favorite && { favoriteId: p.favorite.id }), ...(p.kind === "point" && { lat: p.lat, lng: p.lng, ...(p.area && { area: p.area }) }) } : null);
const restorePlace = (ctx, p) => {
    if (!p) return null;
    if (p.kind === "favorite") {
        const favorite = ctx.favorites.find((f) => f.id === p.favoriteId);
        return favorite ? { kind: "favorite", name: favorite.label, favorite } : null;
    }
    if (p.kind === "point") return { kind: "point", name: p.name, lat: p.lat, lng: p.lng, ...(p.area && { area: p.area }) };
    return { kind: p.kind, name: p.name };
};

// ---------------------------------------------------------------- الردود
const reply = (text, intent, data = {}, extra = {}) => ({ text, intent, data, ...extra });

const suggestionsFor = (lang, kind) =>
    ({
        start: tr(lang, ["عاوز اروح العتبة", "من حلوان للجيزة بكرة الساعة 8 الصبح", "رصيدي كام؟", "حجوزاتي"], ["I want to go to Attaba", "From Helwan to Giza tomorrow at 8 am", "My balance", "My bookings"]),
        options: tr(lang, ["احجز 1", "احجز 1 وادفع من المحفظة", "عاوز أرخص", "من غير تحويل"], ["book 1", "book 1 and pay with wallet", "cheaper please", "no transfers"]),
        pay: tr(lang, ["ادفع من المحفظة", "ادفع بالكارت", "الغي الحجز"], ["pay with wallet", "pay by card", "cancel the booking"]),
        ticket: tr(lang, ["تذكرتي", "حجوزاتي", "عاوز اروح مكان تاني"], ["my ticket", "my bookings", "plan another trip"]),
        help: tr(lang, ["عاوز اروح العتبة", "ازاي احجز قطر؟", "ازاي اشحن المحفظة؟", "التطبيق بيعمل ايه؟"], ["I want to go to Attaba", "How do I book a train?", "How do I top up?", "What does the app do?"])
    })[kind];

// ---------------------------------------------------------------- انا فين؟ + أقرب أماكن أركب منها
// بيتنده لما المستخدم يدوس 📍 في الشات (action "location") أو يسأل "انا فين" / "فين اقرب محطة".
const NEAR_LIMIT_M = 3000;     // أبعد مسافة نعتبرها "قريبة" (مشي أو مشوار قصير)
const WALK_DETOUR = 1.25;      // المسافة في الشارع أطول من الخط المستقيم
const lineLabel = (lang, g) => {
    const n = lineNames(g);
    return lang === "en" ? `${g.mode} ${n.en}` : `${MODE_AR[g.type] ?? g.mode} ${n.ar}`;
};
export const nearestStations = (network, point, { limit = 3 } = {}) => {
    const byName = new Map();
    for (const s of network.stations.values()) {
        if (s.lat === null || s.lng === null || !s.opened || !s.group) continue;
        const meters = haversine(point, s);
        const key = s.name.toLowerCase();
        const e = byName.get(key);
        if (!e) byName.set(key, { name: s.name, nameAr: s.nameAr, lat: s.lat, lng: s.lng, meters, lines: [s.group] });
        else {
            if (!e.lines.includes(s.group)) e.lines.push(s.group);
            if (meters < e.meters) Object.assign(e, { meters, lat: s.lat, lng: s.lng });
        }
    }
    return [...byName.values()].sort((a, b) => a.meters - b.meters).slice(0, limit)
        .map((e) => ({ ...e, meters: Math.round(e.meters), walkMinutes: Math.max(1, Math.round((e.meters * WALK_DETOUR) / JOURNEY_WALK_SPEED_M_MIN)) }));
};

const whereAmI = async (ctx) => {
    const { lang, network, state } = ctx;
    if (!ctx.location) {
        return reply(
            tr(lang, "عشان أقولك انت فين وأقرب محطة ليك، دوس 📍 (استخدم موقعي) تحت ووافق على مشاركة الموقع.", "To tell you where you are and the nearest station, tap 📍 (use my location) below and allow location access."),
            "ask_location", {}, { suggestions: suggestionsFor(lang, "start") });
    }
    const point = { lat: ctx.location.lat, lng: ctx.location.lng };
    let where = null;
    try { where = await reverseGeocode(point.lat, point.lng, lang); } catch (error) { console.error("[chat] reverse geocode failed:", error.message); }
    const near = nearestStations(network, point, { limit: 3 });
    const close = near.filter((s) => s.meters <= NEAR_LIMIT_M);
    const name = (s) => String(lang === "en" ? s.name : s.nameAr || s.name).replace(/^(محطة|محطه)\s+/, "").replace(/\s+Station$/i, "");
    const lines = (s) => [...new Set(s.lines.map((g) => lineLabel(lang, g)))].join(tr(lang, " و", " and "));
    const rough = ctx.location.accuracy && ctx.location.accuracy > 150
        ? tr(lang, ` (موقعك تقريبي، في حدود ${Math.round(ctx.location.accuracy)} متر)`, ` (approximate, within ${Math.round(ctx.location.accuracy)} m)`) : "";

    const head = where
        ? tr(lang, `📍 انت دلوقتي في ${where.label}${rough}.`, `📍 You are now at ${where.label}${rough}.`)
        : tr(lang, `📍 لقيت موقعك${rough}.`, `📍 Got your location${rough}.`);
    let body;
    if (close.length) {
        const first = close[0];
        body = [
            tr(lang, `أقرب مكان تركب منه: محطة ${name(first)} (${lines(first)})، على بعد ${distText(lang, first.meters)}، حوالي ${minutesText(lang, first.walkMinutes)} مشي.`,
                `The nearest place to board: ${name(first)} station (${lines(first)}), ${distText(lang, first.meters)} away, about ${first.walkMinutes} min on foot.`),
            ...(close.length > 1 ? [tr(lang, "وكمان قريب منك:", "Also close to you:"), ...close.slice(1).map((s) => tr(lang,
                `• محطة ${name(s)} (${lines(s)}): ${distText(lang, s.meters)}، ${minutesText(lang, s.walkMinutes)} مشي`,
                `• ${name(s)} station (${lines(s)}): ${distText(lang, s.meters)}, ${s.walkMinutes} min walk`))] : [])
        ];
        if (first.walkMinutes > 20) body.push(tr(lang, "المسافة كبيرة مشي، ممكن تاخد ميكروباص أو تاكسي لحد المحطة.", "That's a long walk; a microbus or taxi to the station may be easier."));
    } else if (near.length) {
        const first = near[0];
        body = [tr(lang,
            `مفيش محطة قريبة منك مشي. أقرب محطة: ${name(first)} (${lines(first)}) على بعد ${distText(lang, first.meters)}، الأسهل تاخد ميكروباص أو تاكسي لحد هناك.`,
            `No station within walking distance. The nearest is ${name(first)} (${lines(first)}), ${distText(lang, first.meters)} away; a microbus or taxi there is easiest.`)];
    } else {
        body = [tr(lang, "مفيش محطات من اللي بنحجزها قريبة من مكانك.", "None of the stations we book are near you.")];
    }
    body.push(tr(lang, "قولي رايح فين وأنا أطلعلك أحسن طريق من مكانك على طول.", "Tell me where you're going and I'll find the best route from right here."));

    // the next "عاوز اروح ..." starts from here without asking again
    state.awaiting = state.awaiting === "origin" ? state.awaiting : "destination";
    state.draft = state.awaiting === "destination" ? { from: { kind: "here" }, departAt: null, prefs: {} } : state.draft;
    return reply([head, ...body].join("\n"), "where_am_i",
        { where, location: point, nearest: near.map((s) => ({ name: s.name, nameAr: s.nameAr, lat: s.lat, lng: s.lng, meters: s.meters, walkMinutes: s.walkMinutes, lines: s.lines.map((g) => g.label) })) },
        { suggestions: tr(lang, ["عاوز اروح العتبة", "عاوز اروح مول مصر", "اقرب محطة مترو"], ["I want to go to Attaba", "Take me to Mall of Egypt", "nearest metro station"]) });
};

// أقرب مواصلات لمكان (مول، شارع، محل...) لقيناه على الخريطة
const nearTransport = (ctx, place) => {
    const { lang, network } = ctx;
    if (!place || place.lat === undefined || place.lat === null) return null;
    const near = nearestStations(network, { lat: Number(place.lat), lng: Number(place.lng) }, { limit: 3 });
    if (!near.length) return null;
    const name = (st) => String(lang === "en" ? st.name : st.nameAr || st.name).replace(/^(محطة|محطه)\s+/, "").replace(/\s+Station$/i, "");
    const lines = (st) => [...new Set(st.lines.map((g) => lineLabel(lang, g)))].join(tr(lang, " و", " and "));
    const title = `📍 ${place.name}${place.area && place.area !== place.name ? ` (${place.area})` : ""}`;
    const close = near.filter((st) => st.meters <= NEAR_LIMIT_M);
    const notOpen = place.kind === "station" && place.opened === false
        ? tr(lang, `محطة ${place.name} لسه مش شغالة. `, `${place.name} station isn't open yet. `) : "";
    if (close.length && close[0].meters <= 80) {
        return {
            text: [
                tr(lang, `${title}: هو نفسه محطة ${name(close[0])} (${lines(close[0])})، تقدر تركب منها على طول.`, `${title}: it is ${name(close[0])} station itself (${lines(close[0])}); you can board right there.`),
                ...close.slice(1).map((st) => tr(lang, `• وقريب منه كمان محطة ${name(st)} (${lines(st)}): ${distText(lang, st.meters)}`, `• also near: ${name(st)} station (${lines(st)}): ${distText(lang, st.meters)}`))
            ].join("\n"),
            nearest: near.map((st) => ({ name: st.name, nameAr: st.nameAr, lat: st.lat, lng: st.lng, meters: st.meters, walkMinutes: st.walkMinutes, lines: st.lines.map((g) => g.label) }))
        };
    }
    const text = notOpen + (close.length
        ? [
            tr(lang, `${title}: أقرب مواصلات ليه محطة ${name(close[0])} (${lines(close[0])})، على بعد ${distText(lang, close[0].meters)} (حوالي ${minutesText(lang, close[0].walkMinutes)} مشي من المحطة).`,
                `${title}: the nearest transport is ${name(close[0])} station (${lines(close[0])}), ${distText(lang, close[0].meters)} away (about ${minutesText(lang, close[0].walkMinutes)} on foot from the station).`),
            ...close.slice(1).map((st) => tr(lang, `• كمان محطة ${name(st)} (${lines(st)}): ${distText(lang, st.meters)}`, `• also ${name(st)} station (${lines(st)}): ${distText(lang, st.meters)}`)),
            ...(close[0].walkMinutes > 20 ? [tr(lang, "المسافة من المحطة كبيرة مشي، الأسهل تكمّل بميكروباص أو تاكسي.", "It's a long walk from the station; a microbus or taxi for the last part is easier.")] : [])
        ].join("\n")
        : tr(lang, `${title}: مفيش محطة قريبة منه مشي. أقرب محطة ${name(near[0])} (${lines(near[0])}) على بعد ${distText(lang, near[0].meters)}، ومنها تكمّل بميكروباص أو تاكسي.`,
            `${title}: no station within walking distance. The nearest is ${name(near[0])} (${lines(near[0])}), ${distText(lang, near[0].meters)} away; take a microbus or taxi from there.`));
    return { text, nearest: near.map((st) => ({ name: st.name, nameAr: st.nameAr, lat: st.lat, lng: st.lng, meters: st.meters, walkMinutes: st.walkMinutes, lines: st.lines.map((g) => g.label) })) };
};

// where a destination really is, when it is worth telling the user what's near it: a place found on the map,
// or a station that isn't open yet (the trip can't end there)
const destinationPlace = (ctx, destination) => {
    if (!destination) return null;
    if (destination.kind === "point") return destination;
    if (destination.kind !== "station") return null;
    const s = [...ctx.network.stations.values()].find((x) => x.name === destination.name && x.lat !== null);
    if (!s || s.opened) return null;
    return { kind: "station", name: ctx.lang === "en" ? s.name : s.nameAr || s.name, lat: s.lat, lng: s.lng, opened: false };
};

// "فين اقرب محطة لمول مصر" / "nearest station to Cairo Festival City"
const NEAR_TO_RE = /(?:^| )(?:اقرب|اقريب) (?:محطه مترو|محطه|محطات|مواصلات|مواصله|مترو|مكان اركب منه|حاجه اركبها)(?: مترو)? (.+)$/;
const NEAR_TO_EN = /(?:nearest|closest) (?:metro station|station|stations|metro|transport|transit)(?: stop)? (?:to|near|for|from|by) (.+)$/;
const nearTarget = (text) => {
    const bare = normalize(String(text).replace(/[؟?،,.!]/g, " "));
    const m = bare.match(NEAR_TO_RE) ?? bare.match(NEAR_TO_EN);
    if (!m) return null;
    const t = m[1].replace(/^(لـ|الي|الى|من|عند|جنب|ناحيه|حوالين|في|ف|ل)\s+/, "").trim();
    return t.length >= 2 ? t : null;
};
const nearestToPlace = async (ctx, target) => {
    const { lang, network, state } = ctx;
    // a station itself: say so
    // only when the whole question is the station's name ("جامعة عين شمس" is not "عين شمس" station)
    const st = extractPlaces(target, network, ctx.favorites, { allowFuzzy: false })[0];
    let place = null;
    if (st?.kind === "station" && normalize(st.text ?? "") === normalize(target)) {
        const s = [...network.stations.values()].find((x) => x.name === st.name && x.lat !== null);
        if (s) place = { kind: "station", name: lang === "en" ? s.name : s.nameAr || s.name, stationName: s.name, lat: s.lat, lng: s.lng, opened: s.opened };
    }
    if (!place) {
        // "لجامعه عين شمس": the ل is "to", so search without it first
        let found = /^ل[^ل]/.test(target) && target.length > 3 ? await findOnMap(target.slice(1), ctx.location, ctx.lang) : null;
        if (!found || found.error) found = await findOnMap(target, ctx.location, ctx.lang);
        if (found?.error) return reply(tr(lang, "خدمة الخرايط مش متاحة دلوقتي، جرّب كمان شوية أو اكتب اسم أقرب محطة.", "The map search is down right now; try again shortly or type the nearest station."), "map_down");
        if (!found) return reply(tr(lang, `مش لاقي "${target}" على الخريطة. اكتبه بشكل تاني أو اكتب اسم المنطقة.`, `I couldn't find "${target}" on the map. Try another spelling or the area name.`), "place_not_found", { query: target }, { suggestions: suggestionsFor(lang, "start") });
        place = found;
    }
    const info = nearTransport(ctx, place);
    if (!info) return reply(tr(lang, "مفيش محطات من اللي بنحجزها قريبة من المكان ده.", "None of the stations we book are near that place."), "no_nearby", { place });
    // the next answer ("من حلوان" / 📍) plans the trip there
    state.awaiting = "origin";
    state.draft = { to: serializePlace(place.kind === "station" ? { kind: "station", name: place.stationName } : place), departAt: null, prefs: {} };
    return reply(
        info.text + "\n\n" + tr(lang, "عاوز أطلعلك الطريق لحد هناك؟ قولي انت فين أو دوس 📍.", "Want the route there? Tell me where you are or tap 📍."),
        "near_place", { place: { name: place.name, area: place.area ?? null, lat: place.lat, lng: place.lng }, nearest: info.nearest },
        { suggestions: tr(lang, ["شارك موقعي", "من حلوان", "من التحرير"], ["use my location", "from Helwan", "from Tahrir"]) });
};

// ---------------------------------------------------------------- البحث عن مسارات
const plan = async (ctx, { origin, destination, departAt, prefs, note, retried = false }) => {
    const { lang, network, state } = ctx;
    if (!destination) {
        state.awaiting = "destination";
        state.draft = { from: serializePlace(origin), departAt: departAt?.toISOString?.() ?? departAt ?? null, prefs };
        return reply(tr(lang, "تمام، عاوز تروح فين؟ اكتب اسم المحطة أو المكان.", "Sure, where do you want to go? Type a station or place name."), "ask_destination", { awaiting: "destination" }, { suggestions: tr(lang, ["العتبة", "الجيزة", "حلوان"], ["Attaba", "Giza", "Helwan"]) });
    }
    let from = placeInput(ctx, origin);
    if (!from && !origin && ctx.location) {
        from = { lat: ctx.location.lat, lng: ctx.location.lng };
        origin = { kind: "here" };
    }
    if (!from) {
        state.awaiting = "origin";
        state.draft = { to: serializePlace(destination), departAt: departAt?.toISOString?.() ?? departAt ?? null, prefs };
        const toName = placeLabel(lang, network, destination);
        const destInfo = nearTransport(ctx, destinationPlace(ctx, destination));
        return reply(
            (destInfo ? destInfo.text + "\n\n" : "") + tr(lang, `هتروح ${toName}. انت فين دلوقتي؟ شارك موقعك أو اكتب اسم أقرب محطة ليك.`, `Going to ${toName}. Where are you now? Share your location or type the nearest station.`),
            "ask_origin",
            { awaiting: "origin", destination: placeLabel(lang, network, destination), ...(destInfo && { destinationNearest: destInfo.nearest }) },
            { suggestions: tr(lang, ["شارك موقعي", "من حلوان", "من البيت"], ["use my location", "from Helwan", "from home"]) }
        );
    }
    const to = placeInput(ctx, destination);

    const body = {
        from,
        to,
        ...(departAt && { departAt: new Date(departAt).toISOString() }),
        preferences: preferencesForAi(prefs ?? {}),
        maxOptions: MAX_OPTIONS
    };
    let result = await attempt(() => recommendJourneys(ctx.user, body));
    let source = "ai";
    // اسم معروف بس مش محطة فعلية في الشبكة (زي "مول مصر") -> ندور عليه في الخريطة ونجرب تاني مرة واحدة
    if (!result.ok && !retried && /no station matches/i.test(result.message)) {
        const which = /^origin/i.test(result.message) ? "origin" : "destination";
        const bad = which === "origin" ? origin : destination;
        if (bad?.kind === "station") {
            const found = await findOnMap(bad.name, ctx.location, ctx.lang);
            if (found && !found.error) {
                return plan(ctx, {
                    origin: which === "origin" ? found : origin,
                    destination: which === "destination" ? found : destination,
                    departAt, prefs, note, retried: true
                });
            }
        }
    }
    // الـ AI واقف: نكمّل بالمخطط الداخلي عشان المستخدم مايتعطلش
    if (!result.ok && (result.status === 503 || result.status === 502)) {
        source = "planner";
        result = await attempt(() => searchJourneys(ctx.user, {
            from,
            to,
            ...(departAt && { departAt: new Date(departAt).toISOString() }),
            ...(prefs?.maxTransfers !== undefined && { maxTransfers: prefs.maxTransfers }),
            ...(prefs?.preferredModes?.length && { modes: prefs.preferredModes })
        }));
    }
    if (!result.ok) {
        state.awaiting = null;
        const destInfo = nearTransport(ctx, destinationPlace(ctx, destination));
        if (destInfo) {
            return reply(
                destInfo.text + "\n\n" + tr(lang, "مقدرتش أطلّع طريق كامل لحد هناك من المواصلات اللي بنحجزها. تقدر تروح لأقرب محطة ليه وتكمّل بميكروباص أو تاكسي، أو قولي محطة قريبة منه.", "I couldn't build a full route there with the transport we book. Go to the nearest station above and finish by microbus or taxi, or tell me a station near it."),
                "no_route", { error: result.message, destinationNearest: destInfo.nearest }, { suggestions: suggestionsFor(lang, "start") });
        }
        return reply(
            tr(lang, `مقدرتش ألاقي مسار: ${result.message}. جرّب اسم محطة تاني أو اكتب اسمها بالإنجليزي.`, `I couldn't find a route: ${result.message}. Try another station name.`),
            "no_route",
            { error: result.message, details: result.details },
            { suggestions: suggestionsFor(lang, "start") }
        );
    }

    let options = (result.value.options ?? []).filter((o) => o.bookable && o.proposalToken);
    if (source === "planner" && prefs?.objective) {
        const key = { cheapest: (o) => o.totalPrice, fastest: (o) => new Date(o.arrivalTime).getTime(), fewest_transfers: (o) => o.transfers }[prefs.objective];
        if (key) options.sort((a, b) => key(a) - key(b));
    }
    options = options.slice(0, MAX_OPTIONS);

    state.awaiting = null;
    state.draft = null;
    state.lastQuery = { origin: serializePlace(origin), destination: serializePlace(destination), departAt: departAt ? new Date(departAt).toISOString() : null, prefs: prefs ?? {} };
    if (origin?.kind === "here") state.lastQuery.originPoint = from;

    const fromName = placeLabel(lang, network, origin);
    const toName = placeLabel(lang, network, destination);
    if (!options.length) {
        state.options = [];
        return reply(
            tr(lang, `مفيش رحلات تتحجز دلوقتي من ${fromName} لـ ${toName}.`, `There are no bookable trips from ${fromName} to ${toName} right now.`),
            "no_route",
            { source },
            { suggestions: suggestionsFor(lang, "start") }
        );
    }

    state.options = options.map((o, i) => ({ n: i + 1, token: o.proposalToken, totalPrice: o.totalPrice, labels: o.labels ?? [] }));
    state.optionsAt = new Date().toISOString();

    const top = options[0];
    const why = top.ai?.explanation?.[lang === "en" ? "en" : "ar"];
    const destInfo = nearTransport(ctx, destinationPlace(ctx, destination));
    // like a person would say it: the best route step by step, then the other choices in one line each
    const others = options.slice(1).map((o, i) => tr(lang,
        `${i + 2}) ${minutesText(lang, o.directions?.totalMinutes ?? o.totalMinutes)}، ${money(lang, o.totalPrice)}: ${routeLine(lang, o, network)}`,
        `${i + 2}) ${o.directions?.totalMinutes ?? o.totalMinutes} min, ${money(lang, o.totalPrice)}: ${routeLine(lang, o, network)}`));
    const lines = [
        ...(note ? [note] : []),
        ...(destInfo ? [destInfo.text] : []),
        tr(lang, `من ${fromName} لـ ${toName}:`, `From ${fromName} to ${toName}:`) + "\n" + bestRouteText(lang, top, network),
        ...(why ? [tr(lang, `ليه ده الأحسن: ${why}`, `Why this one: ${why}`)] : []),
        ...(others.length ? [tr(lang, "ولو حابب طريق تاني:", "Other ways:") + "\n" + others.join("\n")] : []),
        tr(lang, `تحب أحجزلك؟ قول "احجز" (أو "احجز 2")، أو "احجز وادفع من المحفظة"، أو دوس "احجز من الموقع" وكمّل من صفحة الحجز.`,
            `Shall I book it? Say "book" (or "book 2"), "book and pay with wallet", or tap "Book on the site" to finish on the booking page.`)
    ];
    return reply(lines.join("\n\n"), "trip_options", {
        source,
        from: fromName,
        to: toName,
        warnings: result.value.warnings ?? [],
        proposalExpiresAt: result.value.proposalExpiresAt,
        options: options.map((o, i) => optionSummary(o, i + 1))
    }, { suggestions: suggestionsFor(lang, "options") });
};

const replanFromState = (ctx, overrides = {}, note) => {
    const q = ctx.state.lastQuery;
    let origin = restorePlace(ctx, q.origin);
    if (origin?.kind === "here" && !ctx.location && q.originPoint) ctx.location = { lat: q.originPoint.lat, lng: q.originPoint.lng };
    return plan(ctx, {
        origin,
        destination: restorePlace(ctx, q.destination),
        departAt: overrides.departAt ?? q.departAt,
        prefs: { ...q.prefs, ...overrides.prefs },
        note
    });
};

// ---------------------------------------------------------------- الدفع
const pickPayment = async (ctx, amount, source) => {
    if (amount <= 0) return { source: "wallet" };
    if (source === "wallet") return { source: "wallet" };
    const methods = await listPaymentMethods(ctx.user);
    if (source === "method") return methods[0] ? { source: "method", paymentMethodId: methods[0].id, label: `${methods[0].provider} **** ${methods[0].last4 ?? ""}` } : null;
    // من غير تحديد: المحفظة لو الرصيد يكفي، وإلا الكارت الأساسي
    const wallet = await getWallet(ctx.user);
    if (Number(wallet.balance) >= amount) return { source: "wallet" };
    return methods[0] ? { source: "method", paymentMethodId: methods[0].id, label: `${methods[0].provider} **** ${methods[0].last4 ?? ""}` } : null;
};

const noPaymentReply = async (ctx, amount) => {
    const { lang } = ctx;
    const wallet = await getWallet(ctx.user);
    return reply(
        tr(lang,
            `رصيد محفظتك ${money(lang, Number(wallet.balance))} ومش كفاية لـ ${money(lang, amount)}، ومفيش كارت محفوظ. اشحن المحفظة أو ضيف كارت من صفحة الدفع وبعدها قولي "ادفع".`,
            `Your wallet balance is ${money(lang, Number(wallet.balance))}, not enough for ${money(lang, amount)}, and there is no saved card. Top up or add a card, then say "pay".`),
        "payment_method_needed",
        { balance: Number(wallet.balance), amount, actions: ["POST /payment/wallet/topup", "POST /payment/methods"] },
        { suggestions: suggestionsFor(lang, "pay") }
    );
};

const ticketReply = async (ctx, bookingId, headline) => {
    const { lang } = ctx;
    const pass = await attempt(() => getPassByBooking(ctx.user, bookingId));
    if (!pass.ok) {
        return reply(`${headline}\n${tr(lang, "التذكرة هتظهر في صفحة حجوزاتك.", "Your ticket is in your bookings.")}`, "booking_paid", { bookingId }, { bookingId, suggestions: suggestionsFor(lang, "ticket") });
    }
    const p = pass.value;
    const legs = (p.legs ?? []).map((l) => `   ${l.position}) ${l.from?.name} ${tr(lang, "←", "->")} ${l.to?.name}${l.plannedBoardAt ? ` (${when(lang, l.plannedBoardAt)})` : ""}`);
    const text = [
        headline,
        tr(lang, "ده الـ QR بتاعك، كود واحد للرحلة كلها: امسحه على بوابة الدخول في أول محطة وبوابة الخروج في آخر محطة، ومن غير سكان لما تغيّر الخط.", "Here is your QR, one code for the whole trip: scan it at the entry of your first station and the exit of your final station (no scan when you change lines)."),
        ...legs,
        p.validFrom && p.validUntil ? tr(lang, `صالح من ${when(lang, p.validFrom)} لحد ${when(lang, p.validUntil)}.`, `Valid from ${when(lang, p.validFrom)} until ${when(lang, p.validUntil)}.`) : null
    ].filter(Boolean).join("\n");
    return reply(text, "ticket", { bookingId, pass: p }, { bookingId, suggestions: suggestionsFor(lang, "ticket") });
};

const methodName = (lang, payment) => (payment?.methodLabel === "wallet" || payment?.source === "wallet" ? tr(lang, "المحفظة", "wallet") : payment?.methodLabel);
const paidHeadline = (ctx, booking, payment) =>
    tr(ctx.lang,
        `تم الحجز والدفع (${money(ctx.lang, Number(booking.totalCost))}${methodName(ctx.lang, payment) ? ` - ${methodName(ctx.lang, payment)}` : ""}).`,
        `Booked and paid (${money(ctx.lang, Number(booking.totalCost))}${methodName(ctx.lang, payment) ? ` - ${methodName(ctx.lang, payment)}` : ""}).`);

// الحجز مقفول لحد ما الراكب يكمّل بياناته (الاسم والسن والرقم القومي ووسيلة دفع)
const profileIncompleteReply = (ctx, result) => reply(
    tr(ctx.lang, "قبل ما أحجزلك لازم تكمّل بياناتك الأول: الاسم والسن والرقم القومي ووسيلة دفع. دي خطوة مرة واحدة بس.", "Before I can book, please complete your profile once: name, age, national ID and a payment method."),
    "profile_incomplete",
    { missing: result.details?.missing ?? [], link: "onboarding.html" },
    { suggestions: [] }
);
const isProfileIncomplete = (result) => result.status === 403 && result.details?.code === "profile_incomplete";

const paymentFailedReply = (ctx, bookingId, result) => {
    const { lang } = ctx;
    const reason = result.details?.reason ?? result.message;
    const friendly = {
        insufficient_wallet_balance: tr(lang, "رصيد المحفظة مش كفاية", "your wallet balance is not enough"),
        card_declined: tr(lang, "البنك رفض الكارت", "the card was declined"),
        insufficient_funds: tr(lang, "الكارت مفيهوش رصيد كفاية", "the card has insufficient funds")
    }[reason] ?? result.message;
    ctx.state.pendingPayment = { bookingId };
    return reply(
        tr(lang, `الحجز اتعمل بس الدفع مانجحش: ${friendly}. الحجز محجوز ليك ${BOOKING_HOLD_MINUTES} دقيقة، جرّب تدفع تاني بطريقة تانية.`, `The booking was created but payment failed: ${friendly}. It is held for ${BOOKING_HOLD_MINUTES} minutes, try another payment method.`),
        "payment_failed",
        { bookingId, reason },
        { bookingId, suggestions: suggestionsFor(lang, "pay") }
    );
};

const chooseOption = async (ctx, choice, paySource) => {
    const { lang, state } = ctx;
    const options = state.options ?? [];
    if (!options.length) {
        return reply(tr(lang, "مفيش اقتراحات مفتوحة دلوقتي. قولي رايح فين وأنا أدورلك.", "There are no open options. Tell me where you want to go."), "no_options", {}, { suggestions: suggestionsFor(lang, "start") });
    }
    let picked;
    if (choice.index) picked = options.find((o) => o.n === choice.index);
    else if (choice.label === "recommended") picked = options[0];
    else picked = options.find((o) => o.labels.includes(choice.label)) ?? null;
    if (!picked) {
        return reply(tr(lang, `اختار رقم من 1 لـ ${options.length}.`, `Choose a number from 1 to ${options.length}.`), "invalid_choice", { options: options.length }, { suggestions: suggestionsFor(lang, "options") });
    }

    let payment = null;
    if (paySource) {
        payment = await pickPayment(ctx, picked.totalPrice, paySource === "auto" ? null : paySource);
        if (!payment && paySource !== "auto") return noPaymentReply(ctx, picked.totalPrice);
    }
    const { label, ...paymentBody } = payment ?? {};
    const result = await attempt(() => bookJourney(ctx.user, { proposalToken: picked.token, ...(payment && { payment: paymentBody }) }));

    if (!result.ok) {
        if (isProfileIncomplete(result)) return profileIncompleteReply(ctx, result);
        if (result.status === 409 && /expired|price changed/i.test(result.message) && state.lastQuery) {
            return replanFromState(ctx, {}, tr(lang, "الاقتراحات اللي فاتت انتهت صلاحيتها، دي اقتراحات جديدة بأحدث مواعيد:", "Those options expired, here are fresh ones:"));
        }
        if (result.status === 409 && result.details?.bookingId) {
            state.lastBookingId = result.details.bookingId;
            return reply(tr(lang, "الاقتراح ده اتحجز قبل كده.", "You already booked this option."), "already_booked", { bookingId: result.details.bookingId }, { bookingId: result.details.bookingId, suggestions: suggestionsFor(lang, "ticket") });
        }
        if (result.status === 402 && result.details?.bookingId) return paymentFailedReply(ctx, result.details.bookingId, result);
        return reply(tr(lang, `مقدرتش أحجز: ${result.message}`, `I couldn't book it: ${result.message}`), "booking_failed", { error: result.message }, { suggestions: suggestionsFor(lang, "options") });
    }

    state.options = [];
    const booking = result.value.booking;
    state.lastBookingId = booking.id;

    if (result.value.payment) {
        state.pendingPayment = null;
        return ticketReply(ctx, booking.id, paidHeadline(ctx, booking, result.value.payment));
    }

    state.pendingPayment = { bookingId: booking.id };
    const wallet = await getWallet(ctx.user);
    return reply(
        tr(lang,
            `تمام، حجزتلك الاقتراح رقم ${picked.n} (${money(lang, Number(booking.totalCost))}). الحجز محجوز لحد ${clock(booking.expiresAt)}.\nرصيد محفظتك ${money(lang, Number(wallet.balance))}. تدفع من المحفظة ولا بالكارت؟`,
            `Done, option ${picked.n} is booked (${money(lang, Number(booking.totalCost))}) and held until ${clock(booking.expiresAt)}.\nYour wallet balance is ${money(lang, Number(wallet.balance))}. Pay with wallet or card?`),
        "booking_created",
        { booking: { id: booking.id, status: booking.status, totalCost: Number(booking.totalCost), expiresAt: booking.expiresAt }, balance: Number(wallet.balance) },
        { bookingId: booking.id, suggestions: suggestionsFor(lang, "pay") }
    );
};

const payPending = async (ctx, source) => {
    const { lang, state } = ctx;
    const bookingId = state.pendingPayment?.bookingId;
    if (!bookingId) {
        return reply(tr(lang, "مفيش حجز مستني دفع. قولي رايح فين وأنا أحجزلك.", "There is no booking waiting for payment."), "nothing_to_pay", {}, { suggestions: suggestionsFor(lang, "start") });
    }
    const pending = (await listBookings(ctx.user, { status: "pending", limit: 50 })).bookings?.find((b) => b.id === bookingId);
    if (!pending) {
        state.pendingPayment = null;
        return reply(tr(lang, "الحجز ده مبقاش مستني دفع (يمكن اتدفع أو انتهت مهلته). تحب أدورلك تاني؟", "That booking is no longer waiting for payment (paid or expired)."), "nothing_to_pay", { bookingId }, { suggestions: suggestionsFor(lang, "start") });
    }
    const amount = Number(pending.totalCost);
    const payment = await pickPayment(ctx, amount, source);
    if (!payment) return noPaymentReply(ctx, amount);
    const { label, ...body } = payment;
    const result = await attempt(() => payBooking(ctx.user, bookingId, body));
    if (!result.ok) {
        if (isProfileIncomplete(result)) return profileIncompleteReply(ctx, result);
        if (result.status === 402) return paymentFailedReply(ctx, bookingId, result);
        if (result.status === 409) state.pendingPayment = null;
        return reply(tr(lang, `الدفع مانجحش: ${result.message}`, `Payment failed: ${result.message}`), "payment_failed", { bookingId, error: result.message }, { suggestions: suggestionsFor(lang, "start") });
    }
    state.pendingPayment = null;
    state.lastBookingId = bookingId;
    return ticketReply(ctx, bookingId, paidHeadline(ctx, result.value.booking, result.value.payment));
};

// ---------------------------------------------------------------- باقي الطلبات
const latestBookingId = async (ctx, statuses) => {
    const { bookings = [] } = await listBookings(ctx.user, { limit: 10 });
    return bookings.find((b) => statuses.includes(b.status))?.id ?? null;
};

const showTicket = async (ctx) => {
    const { lang } = ctx;
    let bookingId = ctx.state.lastBookingId;
    if (!bookingId) {
        const { passes = [] } = await listMyPasses(ctx.user);
        bookingId = passes.find((p) => p.status === "active")?.bookingId ?? passes[0]?.bookingId;
    }
    if (!bookingId) return reply(tr(lang, "معندكش تذاكر لسه. قولي رايح فين وأحجزلك.", "You have no tickets yet."), "no_ticket", {}, { suggestions: suggestionsFor(lang, "start") });
    return ticketReply(ctx, bookingId, tr(lang, "دي آخر تذكرة ليك.", "Here is your latest ticket."));
};

const STATUS_AR = { pending: "مستني الدفع", confirmed: "مؤكد", completed: "خلص", cancelled: "ملغي", expired: "انتهى" };

const showBookings = async (ctx) => {
    const { lang } = ctx;
    const { bookings = [] } = await listBookings(ctx.user, { limit: 5 });
    if (!bookings.length) return reply(tr(lang, "معندكش حجوزات لسه.", "You have no bookings yet."), "bookings", { bookings: [] }, { suggestions: suggestionsFor(lang, "start") });
    const lines = bookings.map((b, i) => `${i + 1}) ${when(lang, b.createdAt)} - ${money(lang, Number(b.totalCost))} - ${lang === "en" ? b.status : STATUS_AR[b.status] ?? b.status}`);
    return reply(
        `${tr(lang, "آخر حجوزاتك:", "Your latest bookings:")}\n${lines.join("\n")}`,
        "bookings",
        { bookings: bookings.map((b) => ({ id: b.id, status: b.status, totalCost: Number(b.totalCost), createdAt: b.createdAt })) },
        { suggestions: suggestionsFor(lang, "ticket") }
    );
};

const showBalance = async (ctx) => {
    const wallet = await getWallet(ctx.user);
    return reply(tr(ctx.lang, `رصيد محفظتك ${money(ctx.lang, Number(wallet.balance))}.`, `Your wallet balance is ${money(ctx.lang, Number(wallet.balance))}.`), "balance", { balance: Number(wallet.balance), currency: wallet.currency });
};

const askCancel = async (ctx) => {
    const { lang, state } = ctx;
    const bookingId = state.pendingPayment?.bookingId ?? state.lastBookingId ?? (await latestBookingId(ctx, ["pending", "confirmed"]));
    if (!bookingId) return reply(tr(lang, "مفيش حجز ينفع يتلغي.", "There is no booking to cancel."), "nothing_to_cancel");
    state.awaitingCancel = bookingId;
    return reply(
        tr(lang, `متأكد إنك عاوز تلغي الحجز ده؟ لو مدفوع الفلوس هترجع محفظتك. اكتب "أيوه" للتأكيد أو "لا".`, `Cancel this booking? If it was paid, the money goes back to your wallet. Reply "yes" or "no".`),
        "confirm_cancel",
        { bookingId },
        { bookingId, suggestions: tr(lang, ["أيوه", "لا"], ["yes", "no"]) }
    );
};

const doCancel = async (ctx) => {
    const { lang, state } = ctx;
    const bookingId = state.awaitingCancel;
    state.awaitingCancel = null;
    const result = await attempt(() => cancelBooking(ctx.user, bookingId));
    if (!result.ok) return reply(tr(lang, `مقدرتش ألغي: ${result.message}`, `I couldn't cancel it: ${result.message}`), "cancel_failed", { bookingId, error: result.message });
    if (state.pendingPayment?.bookingId === bookingId) state.pendingPayment = null;
    return reply(tr(lang, "الحجز اتلغى. لو كان مدفوع، الفلوس رجعت محفظتك.", "The booking is cancelled. If it was paid, the money is back in your wallet."), "cancelled", { bookingId, booking: result.value }, { bookingId, suggestions: suggestionsFor(lang, "start") });
};

const faq = (ctx, intents) => {
    const { lang } = ctx;
    if (intents.faqRefund) return reply(tr(lang, "تقدر تلغي الحجز في أي وقت طالما ما دخلتش من البوابة، والفلوس بترجع محفظتك على طول. قولي \"الغي الحجز\" لو عاوز.", "You can cancel at any time as long as you have not entered the gate, and the money goes back to your wallet instantly."), "faq_refund");
    if (intents.faqHowQr) return reply(tr(lang, "بعد الدفع بيطلعلك QR واحد للرحلة كلها. امسحه على بوابة الدخول في أول محطة، ولما توصل امسحه على بوابة الخروج في آخر محطة. ولما تغيّر من خط لخط في النص مش محتاج تعمل سكان. الكود مينفعش يتستخدم بعد ما الرحلة تخلص.", "After payment you get one QR for the whole trip. Scan it at the entry of your first station and the exit of your final station: no scan when you change lines."), "faq_qr");
    if (intents.faqPayMethods) return reply(tr(lang, "تقدر تدفع من محفظة التطبيق أو بكارت (فيزا/ماستركارد/ميزة) أو محفظة موبايل (فودافون كاش، أورانج، اتصالات، وي). تقدر تشحن المحفظة من صفحة الدفع.", "Pay with the in-app wallet, a card (Visa/Mastercard/Meeza) or a mobile wallet."), "faq_payment");
    if (intents.faqHold) return reply(tr(lang, `الحجز بيفضل محجوز ليك ${BOOKING_HOLD_MINUTES} دقيقة لحد ما تدفع، بعدها بيتلغي لوحده.`, `A booking is held for ${BOOKING_HOLD_MINUTES} minutes until you pay.`), "faq_hold");
    return null;
};

// ---------------------------------------------------------------- أي مكان في مصر (مش محطة) -> البحث في الخريطة
// أسماء دارجة لمناطق عشان البحث يلاقي المدينة/الحي نفسه مش شارع بنفس الاسم
const AREA_ALIASES = {
    "اكتوبر": "مدينة 6 أكتوبر", "6 اكتوبر": "مدينة 6 أكتوبر", "سته اكتوبر": "مدينة 6 أكتوبر", "السادس من اكتوبر": "مدينة 6 أكتوبر", "october": "6th of October City", "6 october": "6th of October City", "6th of october": "6th of October City",
    "زايد": "الشيخ زايد", "الشيخ زايد": "الشيخ زايد", "التجمع": "التجمع الخامس", "التجمع الخامس": "التجمع الخامس", "الخامس": "التجمع الخامس", "tagamoa": "التجمع الخامس", "new cairo": "القاهرة الجديدة",
    "العاصمه": "العاصمة الإدارية الجديدة", "العاصمه الاداريه": "العاصمة الإدارية الجديدة", "العاصمه الجديده": "العاصمة الإدارية الجديدة", "new capital": "New Administrative Capital",
    "الرحاب": "مدينة الرحاب", "مدينتي": "مدينتي", "الشروق": "مدينة الشروق", "العبور": "مدينة العبور", "بدر": "مدينة بدر", "العاشر": "مدينة العاشر من رمضان", "العاشر من رمضان": "مدينة العاشر من رمضان",
    "السادات": "مدينة السادات", "15 مايو": "مدينة 15 مايو", "حدائق اكتوبر": "حدائق أكتوبر", "المقطم": "المقطم", "الهرم": "الهرم الجيزة", "فيصل": "شارع فيصل الجيزة",
    "اسكندريه": "الإسكندرية", "الاسكندريه": "الإسكندرية", "اسكندرية": "الإسكندرية", "alex": "Alexandria", "الساحل": "الساحل الشمالي العلمين", "العلمين": "مدينة العلمين الجديدة"
};
const ORIGIN_WORDS = new Set(["من", "from", "مالـ"]);
const DEST_WORDS = new Set(["الي", "لحد", "لغايه", "to", "اروح", "نروح", "يروح", "روح", "رايح", "رايحه", "رايحين", "اوصل", "نوصل", "توصل", "يوصلني", "توصلني", "وصلني", "reach", "go", "ناحيه"]);
// كلمات بتنهي اسم المكان (وقت / تفضيلات / أوامر)
const PHRASE_END = new Set(["بكره", "النهارده", "النهاردا", "الساعه", "ساعه", "الصبح", "بالليل", "بليل", "دلوقتي", "حالا", "بالمترو", "بالقطر", "بالمونوريل", "بالاتوبيس", "ارخص", "اسرع", "من غير", "بدون", "وادفع", "ادفع", "واحجز", "احجز", "المحفظه", "محفظه", "بالمحفظه", "الكارت", "كارت", "بالكارت", "wallet", "card", "و", "عشان", "علشان", "today", "tomorrow", "at", "now", "and", "by", "please", "؟", "?"]);
const FILLER = new Set(["عاوز", "عايز", "عاوزه", "عايزه", "عاوزين", "انا", "احنا", "ازاي", "ازاى", "كيف", "ممكن", "لو", "سمحت", "please", "i", "want", "to", "how", "can", "go", "the", "في", "ف", "يا", "اروح", "نروح", "رايح", "رايحه", "هروح", "هنروح", "محتاج", "حابب", "اوصل", "توصلني", "وصلني", "مكان", "اسمه", "منطقه", "مدينه"]);

// بيطلع الكلام اللي بعد "من" (البداية) واللي بعد "اروح/لـ/الي" (الوجهة) من الرسالة زي ما اتكتب
export const mapPhrases = (text) => {
    const raw = String(text).replace(/[،,.!؟?]/g, " ").split(/\s+/).filter(Boolean);
    const out = { origin: [], dest: [], bare: [] };
    let mode = "bare";
    for (let tok of raw) {
        let n = normalize(tok);
        if (!n) continue;
        // "لاكتوبر" / "للتجمع" / "لـ" / "عالمعادي"
        if (/^لل/.test(n) && n.length > 3) { mode = "dest"; tok = tok.replace(/^لل/, "ال"); n = normalize(tok); }
        else if (/^لـ/.test(tok)) { mode = "dest"; tok = tok.slice(2); n = normalize(tok); if (!n) continue; }
        else if (n === "ل") { mode = "dest"; continue; }
        else if (mode === "origin" && out.origin.length && /^ل/.test(n) && n.length > 3) { mode = "dest"; tok = tok.slice(1); n = normalize(tok); }
        if (/^منال/.test(n)) { mode = "origin"; tok = tok.slice(2); n = normalize(tok); }
        if (ORIGIN_WORDS.has(n)) { mode = "origin"; continue; }
        if (DEST_WORDS.has(n)) { mode = "dest"; continue; }
        if (PHRASE_END.has(n) || /^\d{1,2}([:.]\d{2})?$/.test(n)) { mode = "stop"; continue; }
        if (mode === "stop") continue;
        if (FILLER.has(n) && !out[mode]?.length) continue;
        if (out[mode].length < 6) out[mode].push(tok);
    }
    const join = (a) => a.join(" ").trim();
    return { origin: join(out.origin), dest: join(out.dest), bare: join(out.bare) };
};

const AREA_TYPES = /^(place|boundary):/;
const CAIRO = { lat: 30.0444, lng: 31.2357 };
// near = the user's location (or Cairo): among the map results, the closest one wins, so "سيتي ستارز" is the mall in
// Nasr City and not a neighbourhood near Hurghada. A road loses to a real place (mall, university, shop) nearby.
const findOnMap = async (phrase, near = null, lang = "ar") => {
    const key = normalize(phrase);
    if (!key || key.length < 2) return null;
    const aliased = AREA_ALIASES[key] ?? AREA_ALIASES[key.replace(/^ال/, "")];
    const query = aliased ?? phrase;
    let results = [];
    try {
        results = await geocode(query, { lang });
    } catch (error) {
        console.error("[chat] map search failed:", error.message);
        return { error: true };
    }
    if (!results.length) return null;
    // a known area name ("اكتوبر"، "التجمع") -> the city/area itself; anything else -> the closest result
    const center = near && Number.isFinite(near.lat) ? near : CAIRO;
    const score = (r) => haversine(center, r) / 1000 + (/^highway:/.test(r.type) ? 15 : 0);
    const best = (aliased && results.find((r) => AREA_TYPES.test(r.type))) || results.reduce((a, b) => (score(b) < score(a) ? b : a));
    return { kind: "point", name: best.name || phrase, lat: best.lat, lng: best.lng, ...(best.area && { area: best.area }) };
};

// لو في الرسالة مكان مش محطة (اكتوبر، مول مصر، جامعة القاهرة...) بندور عليه في الخريطة ونضيفه للأماكن
const addMapPlaces = async (ctx, text, places, intents) => {
    const awaiting = ctx.state.awaiting;
    if (!intents.travel && !intents.book && !awaiting && !places.some((p) => p.role)) {
        // رسالة قصيرة من غير أي سياق رحلة (زي "شكراً") مش بندور عليها
        return { places };
    }
    const ph = mapPhrases(text);
    const hasDest = places.some((p) => p.role === "dest") || (awaiting === "destination" && places.length);
    const hasOrigin = places.some((p) => p.role === "origin") || (awaiting === "origin" && places.length);
    const wanted = [];
    if (!hasDest && ph.dest) wanted.push(["dest", ph.dest]);
    if (!hasOrigin && ph.origin) wanted.push(["origin", ph.origin]);
    if (!places.length && !wanted.length && ph.bare && awaiting) wanted.push([null, ph.bare]);
    if (!places.length && !wanted.length && ph.bare && intents.travel) wanted.push(["dest", ph.bare]);
    const extra = [];
    const missing = [];
    for (const [role, phrase] of wanted) {
        // لو الكلام ده أصلاً اسم محطة اتعرفت، مش محتاجين خريطة
        if (places.some((p) => normalize(phrase).includes(normalize(p.name ?? "")) && p.name)) continue;
        const found = await findOnMap(phrase, ctx.location, ctx.lang);
        if (found?.error) return { places, mapDown: true };
        if (found) extra.push({ ...found, role });
        else missing.push(phrase);
    }
    return { places: [...places, ...extra], missing };
};

// ---------------------------------------------------------------- الفهم والتوجيه
const GREETINGS = ["السلام عليكم", "سلام عليكم", "صباح الخير", "مساء الخير", "صباح النور", "مساء النور"];

const respondToText = async (ctx, text) => {
    const { lang, state, network } = ctx;
    let clean = normalize(text);
    for (const g of GREETINGS) clean = clean.replace(normalize(g), " ");

    const intents = detectIntents(text);
    const paying = Boolean(state.pendingPayment && (intents.pay || extractPaymentSource(text)));
    // تصحيح الإملاء بس لما الرسالة شكلها طلب رحلة (عشان "ادفع" ماتتفهمش "ادفو")
    const stationPlaces = extractPlaces(clean, network, ctx.favorites, { allowFuzzy: intents.travel || Boolean(state.awaiting) });

    // كلام عادي ("عامل ايه"، "مين عملك"، نكتة، سلام...) قبل أي بحث في الخريطة، طالما الرسالة مش طلب رحلة
    if (state.options?.length || state.pendingPayment) state.smalltalk = null; // "تمام" هنا معناها اختيار/دفع مش "أنا كويس"
    if (!paying && !state.awaitingCancel && !intents.travel && !intents.book && !stationPlaces.some((p) => p.role) && stationPlaces.length < 2) {
        const chat = smallTalk(text, lang, state);
        if (chat) return reply(chat.text, `smalltalk_${chat.id}`, {}, { suggestions: suggestionsFor(lang, "start") });
    } else {
        state.smalltalk = null;
    }

    // سؤال عن الموقع/التطبيق نفسه ("ازاي اعمل حساب"، "ازاي استخدم الموقع") بيترد عليه قبل أي بحث في الخريطة،
    // حتى لو كنا مستنيين اسم مكان، طالما الرسالة مفيهاش محطات واضحة لرحلة
    const topic = helpTopic(text);
    if (topic && !paying && !(stationPlaces.length && (stationPlaces.some((p) => p.role) || stationPlaces.length >= 2 || intents.travel))) {
        state.awaiting = null;
        return reply(tr(lang, topic.ar, topic.en), `help_${topic.id}`, { topic: topic.id }, { suggestions: suggestionsFor(lang, "help") });
    }

    // "فين اقرب محطة لمول مصر" -> أقرب مواصلات للمكان ده (قبل "انا فين")
    const nearTo = nearTarget(text);
    if (nearTo && !/^(ليا|لي|ليه|مني|عندي|me|here|my location)$/.test(nearTo)) return nearestToPlace(ctx, nearTo);
    // "انا فين؟" / "فين اقرب محطة ليا" / "where am I"
    const bare = ` ${normalize(String(text).replace(/[؟?،,.!]/g, " "))} `;
    if (WHERE_AM_I.some((w) => bare.includes(` ${normalize(w)} `)) && !stationPlaces.some((p) => p.role)) return whereAmI(ctx);

    // أي مكان مش محطة بيتدور عليه في خريطة مصر
    const map = await addMapPlaces(ctx, text, stationPlaces, intents);
    const places = map.places;
    const assigned = assignPlaces(places);
    if (map.missing?.length && !places.length) {
        // رسالة شكلها سؤال (ازاي/ايه/ليه.../؟) ومش اسم مكان: مش "مش لاقيه على الخريطة"، نكمّل للرد العام
        if (looksLikeQuestion(text) && !intents.travel) {
            state.awaiting = null;
            return unknownReply(lang, state);
        }
        return reply(
            tr(lang, `مش لاقي "${map.missing[0]}" على الخريطة. اكتبه بشكل تاني، أو اكتب اسم مكان مشهور جنبه أو اسم المنطقة.`, `I couldn't find "${map.missing[0]}" on the map. Try another spelling, a nearby landmark or the area name.`),
            "place_not_found", { query: map.missing[0] }, { suggestions: suggestionsFor(lang, "start") });
    }
    const time = extractTime(text);
    const prefs = extractPreferences(text);
    const hasPrefs = Boolean(prefs.objective || prefs.maxTransfers !== undefined || prefs.preferredModes.length || prefs.avoidedModes.length);
    const paySource = extractPaymentSource(text);
    const words = clean.split(" ").filter(Boolean).length;

    // 1) تأكيد الإلغاء
    if (state.awaitingCancel) {
        if (intents.yes && !intents.no) return doCancel(ctx);
        state.awaitingCancel = null;
        if (intents.no) return reply(tr(lang, "تمام، مش هلغي حاجة.", "OK, nothing was cancelled."), "cancel_aborted");
    }

    // 1.5) فيه حجز مستني دفع والمستخدم بيقول "ادفع..." = دفع، إلا لو واضح إنه طالب رحلة جديدة
    if (paying && !intents.travel && !places.some((p) => p.role === "dest")) return payPending(ctx, paySource);

    // 2) طلب رحلة (فيه أماكن + سياق رحلة) أو تكملة سؤال "انت فين؟" / "رايح فين؟"
    const markedRole = places.some((p) => p.role);
    const tripLike = places.length && (markedRole || intents.travel || intents.book || state.awaiting || places.length >= 2 || words <= 3);
    if (tripLike && !(state.options?.length && extractChoice(text) && !markedRole && places.length < 2)) {
        let origin = assigned.origin;
        let destination = assigned.destination;
        const draft = state.draft ?? {};
        if (state.awaiting === "origin") {
            origin = origin ?? destination;
            destination = restorePlace(ctx, draft.to);
        } else if (state.awaiting === "destination") {
            destination = destination ?? origin;
            origin = draft.from ? restorePlace(ctx, draft.from) : origin === destination ? null : origin;
        }
        if (origin && destination && origin.kind === destination.kind && origin.name === destination.name) origin = null;
        return plan(ctx, {
            origin,
            destination,
            departAt: time.departAt ?? draft.departAt ?? null,
            prefs: hasPrefs ? prefs : draft.prefs ?? prefs
        });
    }
    // "شارك موقعي" كرد على "انت فين؟"
    if (state.awaiting === "origin" && ctx.location) {
        const draft = state.draft ?? {};
        return plan(ctx, { origin: { kind: "here" }, destination: restorePlace(ctx, draft.to), departAt: time.departAt ?? draft.departAt, prefs: draft.prefs ?? prefs });
    }

    // 3) اختيار اقتراح (+ دفع لو اتطلب)
    if (state.options?.length) {
        // "احجز" / "ايوه احجزلي" right after the suggestions = the best one (option 1)
        const choice = extractChoice(text) ?? ((intents.book || (intents.yes && !state.pendingPayment)) && !intents.cancel ? { index: 1 } : null);
        if (choice) return chooseOption(ctx, choice, paySource ?? (intents.pay ? "auto" : null));
    }

    // 4) الدفع
    if (intents.pay || (state.pendingPayment && (paySource || intents.yes))) return payPending(ctx, paySource);

    // 5) تعديل البحث اللي فات: "طب عاوز أرخص" / "بكرة الساعة 9" / "من غير تحويل"
    if (state.lastQuery && (hasPrefs || time.explicit) && !intents.cancel) {
        return replanFromState(ctx, { ...(time.departAt && { departAt: time.departAt }), ...(hasPrefs && { prefs }) }, tr(lang, "ظبطتلك البحث:", "Updated search:"));
    }

    // 6) عاوز يروح بس من غير مكان
    if (intents.cancel) return askCancel(ctx);
    if (intents.travel || (intents.book && !state.options?.length)) {
        return plan(ctx, { origin: assigned.origin, destination: null, departAt: time.departAt, prefs });
    }

    const answer = faq(ctx, intents);
    if (answer) return answer;
    if (intents.ticket) return showTicket(ctx);
    if (intents.bookings) return showBookings(ctx);
    if (intents.balance) return showBalance(ctx);

    if (intents.thanks) return reply(tr(lang, "العفو! لو محتاج رحلة تانية قولي.", "You're welcome!"), "thanks", {}, { suggestions: suggestionsFor(lang, "start") });
    if (intents.greeting && !intents.help) return reply(greetingReply(lang, state), "greeting", {}, { suggestions: suggestionsFor(lang, "start") });
    if (intents.greeting || intents.help) {
        return reply(
            tr(lang,
                "أهلاً! أنا مساعد ARRIVE.\n• قولي رايح فين (مثلاً \"عاوز اروح العتبة\") وأجيبلك أحسن الطرق وتحجز وتدفع من هنا\n• اسألني عن أي حاجة في التطبيق: إزاي تعمل حساب أو تسجل دخول، تحجز قطر، تشحن المحفظة، تلغي حجز\n• وأقدر أوريك رصيدك وحجوزاتك وتذكرتك.",
                "Hi! I'm the ARRIVE assistant.\n• Tell me where you want to go and I'll find the best routes, then you can book and pay right here\n• Ask me anything about the app: signing up or in, booking a train, topping up, cancelling\n• I can also show your balance, bookings and ticket."),
            "greeting", {}, { suggestions: suggestionsFor(lang, "help") });
    }
    return unknownReply(lang, state);
};

const WHERE_AM_I = ["انا فين", "انا فين دلوقتي", "مكاني فين", "انا في انهي مكان", "انا موجود فين", "اقرب محطه", "اقرب محطه ليا", "فين اقرب محطه", "اقرب مكان اركب منه", "اركب منين", "منين اركب", "اقرب مترو", "اقرب محطه مترو", "where am i", "nearest station", "closest station", "nearest metro", "where can i board"];
// "ازاي ..." / "ايه ..." / "ليه ..." / "?" : a question, not a place name
const QUESTION_WORDS = ["ازاي", "ازاى", "ايه", "ايش", "ليه", "امتي", "امتى", "فين", "مين", "كام", "هل", "كيف", "لماذا", "متي", "ماذا", "how", "what", "why", "when", "where", "who", "which", "can", "is", "are", "do", "does"];
const looksLikeQuestion = (text) => {
    const raw = String(text ?? "").trim();
    if (/[?؟]\s*$/.test(raw)) return true;
    const words = normalize(raw).split(" ").filter(Boolean);
    return words.slice(0, 3).some((w) => QUESTION_WORDS.includes(w));
};
// مفيش "مش متأكد إني فهمت": رد ودود بيتغير كل مرة وبيرجّع الكلام للمواصلات
const unknownReply = (lang, state = {}) => reply(conversationalFallback(lang, state), "unknown", {}, { suggestions: suggestionsFor(lang, "help") });

// أزرار الواجهة (من غير ما المستخدم يكتب)
const respondToAction = async (ctx, action) => {
    const { lang } = ctx;
    switch (action.type) {
        case "choose": {
            const option = Number(action.option);
            if (!Number.isInteger(option) || option < 1) throw BadRequestExeption("action.option must be a positive integer");
            if (action.pay !== undefined && !["wallet", "method", "auto"].includes(action.pay)) throw BadRequestExeption("action.pay must be wallet, method or auto");
            return chooseOption(ctx, { index: option }, action.pay ?? null);
        }
        case "pay":
            if (action.source !== undefined && !["wallet", "method"].includes(action.source)) throw BadRequestExeption("action.source must be wallet or method");
            return payPending(ctx, action.source ?? null);
        case "plan": {
            const toPlace = (value) => {
                if (value === undefined || value === null || value === "") return null;
                if (typeof value === "object" && value.lat !== undefined) {
                    ctx.location = { lat: Number(value.lat), lng: Number(value.lng ?? value.lon) };
                    return { kind: "here" };
                }
                if (typeof value === "object" && value.favoriteId) {
                    const favorite = ctx.favorites.find((f) => f.id === value.favoriteId);
                    if (!favorite) throw BadRequestExeption("favoriteId is not one of your places");
                    return { kind: "favorite", name: favorite.label, favorite };
                }
                return { kind: "station", name: String(typeof value === "object" ? value.name : value) };
            };
            const departAt = action.departAt ? new Date(action.departAt) : null;
            if (departAt && Number.isNaN(departAt.getTime())) throw BadRequestExeption("action.departAt must be a valid date-time");
            const prefs = action.preferences && typeof action.preferences === "object"
                ? { objective: action.preferences.objective, maxTransfers: action.preferences.maxTransfers, preferredModes: action.preferences.preferredModes ?? [], avoidedModes: action.preferences.avoidedModes ?? [] }
                : {};
            return plan(ctx, { origin: toPlace(action.from), destination: toPlace(action.to), departAt, prefs });
        }
        case "cancel":
            if (action.confirm === true && ctx.state.awaitingCancel) return doCancel(ctx);
            return askCancel(ctx);
        case "location":
            // 📍 in the chat: continue a trip that was waiting for "where are you?", otherwise say where the user is
            if (ctx.state.awaiting === "origin" && ctx.location) {
                const draft = ctx.state.draft ?? {};
                return plan(ctx, { origin: { kind: "here" }, destination: restorePlace(ctx, draft.to), departAt: draft.departAt, prefs: draft.prefs ?? {} });
            }
            return whereAmI(ctx);
        case "ticket":
            return showTicket(ctx);
        case "bookings":
            return showBookings(ctx);
        case "balance":
            return showBalance(ctx);
        default:
            throw BadRequestExeption("action.type must be one of: choose, pay, plan, cancel, location, ticket, bookings, balance");
    }
};

// المساعد الذكي (Claude) لو متفعّل، ولو حصل أي خطأ في الاتصال بيه نرجع للمساعد العادي
const agentTools = { plan, chooseOption, payPending, showBalance, showBookings, showTicket, askCancel, doCancel };
export { agentTools as chatTools };
const respondSmart = async (ctx, text) => {
    if (!aiEnabled()) return respondToText(ctx, text);
    const snapshot = structuredClone(ctx.state);
    try {
        return await respondWithAgent(ctx, text, agentTools);
    } catch (error) {
        console.error("[chat-ai] falling back to the rule-based assistant:", error?.status ?? "", error?.message ?? error);
        if (error?.afterTools) {
            // اللي اتعمل (حجز/دفع) فضل زي ما هو؛ نعرض آخر نتيجة لو موجودة
            const ui = error.ui;
            return ui?.intent
                ? { text: ui.text ?? tr(ctx.lang, "تمام.", "Done."), intent: ui.intent, data: ui.data ?? {}, suggestions: ui.suggestions ?? [], bookingId: ui.bookingId }
                : reply(tr(ctx.lang, "حصلت مشكلة مؤقتة في المساعد الذكي، جرّب تاني.", "The smart assistant had a temporary problem, please try again."), "ai_error", {}, { suggestions: suggestionsFor(ctx.lang, "start") });
        }
        // نرجّع الحالة زي ما كانت (من غير محادثة الـ AI اللي فشلت) ونرد بالمساعد العادي
        for (const k of Object.keys(ctx.state)) delete ctx.state[k];
        Object.assign(ctx.state, snapshot);
        return respondToText(ctx, text);
    }
};

// ---------------------------------------------------------------- API
const loadConversation = async (user, conversationId) => {
    if (conversationId === undefined || conversationId === null) return null;
    if (!isUuid(conversationId)) throw BadRequestExeption("invalid conversation id");
    const conversation = await chatconversationmodel.findOne({ where: { id: conversationId, userId: user.id } });
    if (!conversation) throw NotfoundExeption("Conversation not found");
    return conversation;
};

const parseLocation = (location) => {
    if (location === undefined || location === null) return null;
    const lat = Number(location.lat);
    const lng = Number(location.lng ?? location.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 21 || lat > 32 || lng < 24 || lng > 37) {
        throw BadRequestExeption("location must be { lat, lng } inside Egypt");
    }
    const accuracy = Number(location.accuracy);
    return { lat, lng, ...(Number.isFinite(accuracy) && accuracy > 0 && { accuracy: Math.round(accuracy) }) };
};

export const sendMessage = async (user, body = {}) => {
    const { text, action, conversationId } = body ?? {};
    if (text !== undefined && (typeof text !== "string" || !text.trim() || text.length > MAX_TEXT)) {
        throw BadRequestExeption(`text must be 1-${MAX_TEXT} characters`);
    }
    if (action !== undefined && (typeof action !== "object" || action === null || typeof action.type !== "string")) {
        throw BadRequestExeption("action must be an object with a type");
    }
    if (!text && !action) throw BadRequestExeption("text or action is required");
    const location = parseLocation(body.location);
    // the site's language, used when the message has no text (e.g. the 📍 button) so the reply matches the page
    const uiLang = ["ar", "en"].includes(body?.lang) ? body.lang : null;

    let conversation = await loadConversation(user, conversationId);
    if (conversation?.status === "closed") throw BadRequestExeption("This conversation is closed, start a new one");
    conversation ??= await chatconversationmodel.create({ userId: user.id, language: text ? (isArabic(text) ? "ar" : "en") : uiLang ?? "ar" });

    const state = structuredClone(conversation.state ?? {});
    // الموقع بيتفكر نص ساعة عشان "عاوز اروح العتبة" بعد ما شارك موقعه في رسالة قبلها
    if (location) state.location = { ...location, at: Date.now() };
    const remembered = state.location && Date.now() - state.location.at < LOCATION_TTL_MS ? { lat: state.location.lat, lng: state.location.lng, ...(state.location.accuracy && { accuracy: state.location.accuracy }) } : null;

    const lang = text ? (isArabic(text) ? "ar" : "en") : uiLang ?? conversation.language;
    const ctx = {
        user,
        lang,
        state,
        location: location ?? remembered,
        network: await loadNetwork(),
        favorites: await favoritelocationmodel.findAll({ where: { userId: user.id } })
    };

    const userMessage = await chatmessagemodel.create({
        conversationId: conversation.id,
        sender: "user",
        text: text?.trim() ?? `[${action.type}${action.option ? ` ${action.option}` : ""}]`,
        data: { ...(action && { action }), ...(location && { location }) }
    });

    const answer = action ? await respondToAction(ctx, action) : await respondSmart(ctx, text);

    const botMessage = await chatmessagemodel.create({
        conversationId: conversation.id,
        sender: "bot",
        text: answer.text,
        intent: answer.intent,
        data: { ...answer.data, ...(answer.suggestions && { suggestions: answer.suggestions }) },
        bookingId: answer.bookingId ?? null
    });

    conversation.state = state;
    conversation.language = lang;
    conversation.lastMessageAt = new Date();
    conversation.changed("state", true);
    await conversation.save();

    return {
        conversationId: conversation.id,
        userMessage: { id: userMessage.id, text: userMessage.text, createdAt: userMessage.createdAt },
        reply: {
            id: botMessage.id,
            text: botMessage.text,
            intent: botMessage.intent,
            data: answer.data,
            suggestions: answer.suggestions ?? [],
            createdAt: botMessage.createdAt
        }
    };
};

export const listConversations = async (user) => ({
    conversations: await chatconversationmodel.findAll({
        where: { userId: user.id },
        attributes: ["id", "status", "language", "lastMessageAt", "createdAt"],
        order: [["updatedAt", "DESC"]],
        limit: 50
    })
});

export const getConversation = async (user, conversationId) => {
    const conversation = await loadConversation(user, conversationId);
    const messages = await chatmessagemodel.findAll({ where: { conversationId }, order: [["createdAt", "ASC"]], limit: 500 });
    const { state, ...rest } = conversation.toJSON();
    return { conversation: rest, messages };
};

export const closeConversation = async (user, conversationId) => {
    const conversation = await loadConversation(user, conversationId);
    conversation.status = "closed";
    await conversation.save();
    return { id: conversation.id, status: conversation.status };
};

export const giveFeedback = async (user, conversationId, body = {}) => {
    const conversation = await loadConversation(user, conversationId);
    const rating = Number(body?.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw BadRequestExeption("rating must be an integer from 1 to 5");
    if (body?.comment !== undefined && (typeof body.comment !== "string" || body.comment.length > 1000)) throw BadRequestExeption("comment must be text up to 1000 characters");
    let messageId = null;
    if (body?.messageId !== undefined) {
        if (!isUuid(body.messageId)) throw BadRequestExeption("invalid message id");
        const message = await chatmessagemodel.findOne({ where: { id: body.messageId, conversationId: conversation.id, sender: "bot" } });
        if (!message) throw NotfoundExeption("Message not found");
        messageId = message.id;
    }
    return await chatfeedbackmodel.create({ conversationId: conversation.id, messageId, userId: user.id, rating, comment: body?.comment?.trim() || null });
};

// ---- أدمن: جودة الـ chatbot (التقييمات + الرسايل اللي مافهمهاش)
export const chatbotStats = async () => {
    const select = (sql) => sequelize.query(sql, { type: sequelize.QueryTypes.SELECT });
    const [[totals], intents, unknown, [feedback]] = await Promise.all([
        select(`SELECT (SELECT COUNT(*) FROM chat_conversations) AS conversations, COUNT(*) FILTER (WHERE sender = 'user') AS "userMessages",
                       COUNT(DISTINCT "bookingId") FILTER (WHERE intent IN ('ticket','booking_created')) AS "bookingsFromChat"
                  FROM chat_messages`),
        select(`SELECT intent, COUNT(*) AS count FROM chat_messages WHERE sender = 'bot' GROUP BY intent ORDER BY count DESC`),
        // آخر رسايل المستخدمين اللي الـ bot مافهمهاش (عشان نحسّن الفهم)
        select(`SELECT u.text, u."createdAt" FROM chat_messages b
                  JOIN LATERAL (SELECT text, "createdAt" FROM chat_messages u WHERE u."conversationId" = b."conversationId" AND u.sender = 'user' AND u."createdAt" <= b."createdAt" ORDER BY u."createdAt" DESC LIMIT 1) u ON true
                 WHERE b.sender = 'bot' AND b.intent = 'unknown' ORDER BY b."createdAt" DESC LIMIT 20`),
        select(`SELECT COUNT(*) AS count, ROUND(AVG(rating)::numeric, 2) AS average FROM chat_feedback`)
    ]);
    return {
        conversations: Number(totals.conversations),
        userMessages: Number(totals.userMessages),
        bookingsFromChat: Number(totals.bookingsFromChat),
        intents: intents.map((i) => ({ intent: i.intent, count: Number(i.count) })),
        notUnderstood: unknown,
        feedback: { count: Number(feedback.count), averageRating: feedback.average === null ? null : Number(feedback.average) }
    };
};
