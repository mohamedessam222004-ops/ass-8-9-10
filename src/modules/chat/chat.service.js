import { sequelize } from "../../db/connection.db.js";
import { chatconversationmodel, chatfeedbackmodel, chatmessagemodel, favoritelocationmodel } from "../../db/model/index.js";
import { BadRequestExeption, NotfoundExeption } from "../../common/exceptions/error.exceptions.js";
import { isUuid } from "../../common/utils/validators.js";
import { BOOKING_HOLD_MINUTES } from "../config.js";
import { loadNetwork } from "../journey/network.js";
import { recommendJourneys } from "../journey/ai.service.js";
import { bookJourney, searchJourneys } from "../journey/journey.service.js";
import { getPassByBooking, listMyPasses } from "../journey/pass.service.js";
import { payBooking } from "../payment/payment.service.js";
import { getWallet } from "../payment/wallet.service.js";
import { listPaymentMethods } from "../payment/paymentMethod.service.js";
import { cancelBooking, listBookings } from "../booking/booking.service.js";
import { favoriteAsPlace } from "../user/favorite.service.js";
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
    if (place.kind === "favorite") return place.name;
    return lang === "en" ? place.name : stationNames(network).get(place.name) ?? place.name;
};

const legName = (lang, leg) => (lang === "en" ? leg.name : leg.nameAr || leg.name);

const describeOption = (lang, o, n) => {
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
    const times = `   ${tr(lang, "تحرك", "leave")} ${when(lang, o.departureTime)} ${tr(lang, "وتوصل", "arrive")} ${when(lang, o.arrivalTime)}`;
    return [head, ...legs, times].join("\n");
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
    return place.name;
};

const serializePlace = (p) => (p ? { kind: p.kind, name: p.name, ...(p.favorite && { favoriteId: p.favorite.id }) } : null);
const restorePlace = (ctx, p) => {
    if (!p) return null;
    if (p.kind === "favorite") {
        const favorite = ctx.favorites.find((f) => f.id === p.favoriteId);
        return favorite ? { kind: "favorite", name: favorite.label, favorite } : null;
    }
    return { kind: p.kind, name: p.name };
};

// ---------------------------------------------------------------- الردود
const reply = (text, intent, data = {}, extra = {}) => ({ text, intent, data, ...extra });

const suggestionsFor = (lang, kind) =>
    ({
        start: tr(lang, ["عاوز اروح العتبة", "من حلوان للجيزة بكرة الساعة 8 الصبح", "رصيدي كام؟", "حجوزاتي"], ["I want to go to Attaba", "From Helwan to Giza tomorrow at 8 am", "My balance", "My bookings"]),
        options: tr(lang, ["احجز 1", "احجز 1 وادفع من المحفظة", "عاوز أرخص", "من غير تحويل"], ["book 1", "book 1 and pay with wallet", "cheaper please", "no transfers"]),
        pay: tr(lang, ["ادفع من المحفظة", "ادفع بالكارت", "الغي الحجز"], ["pay with wallet", "pay by card", "cancel the booking"]),
        ticket: tr(lang, ["تذكرتي", "حجوزاتي", "عاوز اروح مكان تاني"], ["my ticket", "my bookings", "plan another trip"])
    })[kind];

// ---------------------------------------------------------------- البحث عن مسارات
const plan = async (ctx, { origin, destination, departAt, prefs, note }) => {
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
        return reply(
            tr(lang, `هتروح ${toName}. انت فين دلوقتي؟ شارك موقعك أو اكتب اسم أقرب محطة ليك.`, `Going to ${toName}. Where are you now? Share your location or type the nearest station.`),
            "ask_origin",
            { awaiting: "origin", destination: placeLabel(lang, network, destination) },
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
    const lines = [
        (note ? `${note}\n` : "") +
        tr(lang, `لقيتلك ${options.length} ${options.length === 1 ? "اقتراح" : "اقتراحات"} من ${fromName} لـ ${toName}:`, `I found ${options.length} option${options.length > 1 ? "s" : ""} from ${fromName} to ${toName}:`),
        ...options.map((o, i) => describeOption(lang, o, i + 1)),
        ...(why ? [tr(lang, `ليه رشحت الأول: ${why}`, `Why option 1: ${why}`)] : []),
        tr(lang, `اختار رقم الاقتراح اللي يناسبك (مثلاً "احجز 1")، أو "احجز 1 وادفع من المحفظة" عشان تحجز وتدفع مرة واحدة.`, `Pick an option number (e.g. "book 1"), or "book 1 and pay with wallet" to book and pay at once.`)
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
        tr(lang, "ده الـ QR بتاعك، كود واحد للرحلة كلها: امسحه على بوابة الدخول والخروج في كل مواصلة.", "Here is your QR, one code for the whole trip: scan it at entry and exit of every leg."),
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
    if (intents.faqRefund) return reply(tr(lang, "تقدر تلغي الحجز قبل ميعاد الرحلة بساعة على الأقل، والفلوس بترجع محفظتك على طول. قولي \"الغي الحجز\" لو عاوز.", "You can cancel at least an hour before departure and the money goes back to your wallet instantly."), "faq_refund");
    if (intents.faqHowQr) return reply(tr(lang, "بعد الدفع بيطلعلك QR واحد للرحلة كلها. امسحه على بوابة الدخول، ولما تنزل امسحه على بوابة الخروج، وكرر ده في كل مواصلة. الكود مينفعش يتستخدم بعد ما الرحلة تخلص.", "After payment you get one QR for the whole trip. Scan it at entry and exit of every leg."), "faq_qr");
    if (intents.faqPayMethods) return reply(tr(lang, "تقدر تدفع من محفظة التطبيق أو بكارت (فيزا/ماستركارد/ميزة) أو محفظة موبايل (فودافون كاش، أورانج، اتصالات، وي). تقدر تشحن المحفظة من صفحة الدفع.", "Pay with the in-app wallet, a card (Visa/Mastercard/Meeza) or a mobile wallet."), "faq_payment");
    if (intents.faqHold) return reply(tr(lang, `الحجز بيفضل محجوز ليك ${BOOKING_HOLD_MINUTES} دقيقة لحد ما تدفع، بعدها بيتلغي لوحده.`, `A booking is held for ${BOOKING_HOLD_MINUTES} minutes until you pay.`), "faq_hold");
    return null;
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
    const places = extractPlaces(clean, network, ctx.favorites, { allowFuzzy: intents.travel || Boolean(state.awaiting) });
    const assigned = assignPlaces(places);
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
        const choice = extractChoice(text);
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
    if (intents.greeting || intents.help) {
        return reply(
            tr(lang,
                "أهلاً! أنا مساعد المواصلات. قولي رايح فين (مثلاً \"عاوز اروح العتبة\") وأنا أجيبلك أحسن الطرق بالمواصلات، وتختار وتحجز وتدفع من هنا. وكمان أقدر أوريك رصيدك وحجوزاتك وتذكرتك.",
                "Hi! I'm the transit assistant. Tell me where you want to go and I'll suggest the best routes, then you can book and pay right here."),
            "greeting", {}, { suggestions: suggestionsFor(lang, "start") });
    }
    return reply(
        tr(lang, "مش فاهم قصدك. جرّب تقول رايح فين، مثلاً \"عاوز اروح العتبة من حلوان\".", "Sorry, I didn't get that. Try \"I want to go to Attaba from Helwan\"."),
        "unknown", {}, { suggestions: suggestionsFor(lang, "start") });
};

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
        case "ticket":
            return showTicket(ctx);
        case "bookings":
            return showBookings(ctx);
        case "balance":
            return showBalance(ctx);
        default:
            throw BadRequestExeption("action.type must be one of: choose, pay, plan, cancel, ticket, bookings, balance");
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
    return { lat, lng };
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

    let conversation = await loadConversation(user, conversationId);
    if (conversation?.status === "closed") throw BadRequestExeption("This conversation is closed, start a new one");
    conversation ??= await chatconversationmodel.create({ userId: user.id, language: text && !isArabic(text) ? "en" : "ar" });

    const state = structuredClone(conversation.state ?? {});
    // الموقع بيتفكر نص ساعة عشان "عاوز اروح العتبة" بعد ما شارك موقعه في رسالة قبلها
    if (location) state.location = { ...location, at: Date.now() };
    const remembered = state.location && Date.now() - state.location.at < LOCATION_TTL_MS ? { lat: state.location.lat, lng: state.location.lng } : null;

    const lang = text ? (isArabic(text) ? "ar" : "en") : conversation.language;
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

    const answer = action ? await respondToAction(ctx, action) : await respondToText(ctx, text);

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
