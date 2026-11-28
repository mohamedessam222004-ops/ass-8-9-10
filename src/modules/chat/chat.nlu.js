// =====================================================================
// فهم رسالة المستخدم (عربي مصري + إنجليزي) من غير أي خدمة خارجية:
//   - الأماكن: بتتطابق مع أسماء المحطات الحقيقية (عربي/إنجليزي) + الأماكن المفضلة + "مكاني"
//   - مين البداية ومين الوجهة: من الكلمات اللي قبلها (من / اروح / لـ / to / from ...)
//   - الوقت: بكرة، بعد ساعة، الساعة 8 الصبح، 18:30 ...
//   - التفضيلات: أرخص / أسرع / من غير تحويل / بالمترو بس / من غير مونوريل
//   - النية: حجز رحلة، اختيار اقتراح، دفع، رصيد، حجوزاتي، التذكرة، إلغاء، أسئلة شائعة
// =====================================================================

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

export const normalize = (input) =>
    String(input ?? "")
        .toLowerCase()
        .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
        .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
        .replace(/[ً-ٰٟـ]/g, "") // تشكيل + تطويل
        .replace(/[أإآٱ]/g, "ا")
        .replace(/ى/g, "ي")
        .replace(/ة/g, "ه")
        .replace(/ؤ/g, "و")
        .replace(/ئ/g, "ي")
        .replace(/[^a-z0-9؀-ۿ:]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();

export const isArabic = (text) => /[؀-ۿ]/.test(String(text ?? ""));

// مفتاح المطابقة: من غير "ال" في أول كل كلمة، ومن غير el/al/the في الإنجليزي
const stripWord = (w) => (w.length > 3 && w.startsWith("ال") ? w.slice(2) : w);
const EN_ARTICLES = new Set(["el", "al", "the", "station", "محطه", "ميدان"]);
export const keyOf = (text) =>
    normalize(text)
        .split(" ")
        .filter((w) => w && !EN_ARTICLES.has(w))
        .map(stripWord)
        .join(" ");

// أسماء شائعة مش مكتوبة كده في الكتالوج
const ALIASES = {
    "التحرير": "Sadat", "ميدان التحرير": "Sadat", "وسط البلد": "Sadat", "tahrir": "Sadat", "downtown": "Sadat",
    "رمسيس": "El Shohadaa", "ميدان رمسيس": "El Shohadaa", "ramses": "El Shohadaa",
    "محطه مصر": "Ramses Station", "محطه رمسيس": "Ramses Station",
    "مصر الجديده": "Heliopolis Square", "heliopolis": "Heliopolis Square",
    "المهندسين": "Gamet El Dowal El Arabia", "جامعه الدول": "Gamet El Dowal El Arabia",
    "العاصمه الاداريه": "Capital Central", "العاصمه": "Capital Central", "new capital": "Capital Central",
    "اسكندريه": "Alexandria", "الاسكندريه": "Alexandria", "alex": "Alexandria"
};

// كلمات أوامر مينفعش تتفهم كاسم محطة (ولا بتصحيح الإملاء): "ادفع" قريبة من "ادفو"
const COMMAND_WORDS = new Set(["ادفع", "دفع", "ادفعلي", "احجز", "احجزلي", "الغي", "كنسل", "محفظه", "المحفظه", "بالمحفظه", "رصيد", "رصيدي", "كارت", "الكارت", "بالكارت", "فيزا", "تذكره", "التذكره", "تذكرتي", "حجوزاتي", "ارخص", "اسرع", "pay", "book", "cancel", "wallet", "card", "ticket"]);

const HERE_WORDS = new Set(["مكاني", "موقعي", "هنا", "مكانى", "here", "my location", "current location"]);

// ---------------------------------------------------------------- فهرس الأماكن
// بيتبني مرة لكل شبكة (كاش). المفتاح -> اسم المحطة الإنجليزي (اللي بيتبعت للبحث)
let indexCache = { network: null, index: null };

const buildIndex = (network) => {
    const index = new Map();
    const add = (text, name) => {
        const key = keyOf(text);
        if (key && key.length >= 3 && !index.has(key)) index.set(key, name);
    };
    const stations = [...network.stations.values()].sort((a, b) => Number(b.operating) - Number(a.operating));
    for (const s of stations) {
        for (const raw of [s.name, s.nameAr]) {
            if (!raw) continue;
            add(raw, s.name);
            // "Maadi (Carrefour Maadi)" -> "Maadi" ، "Imbaba / El Qawmiya" -> كل جزء لوحده
            const base = raw.replace(/\(.*?\)/g, " ");
            add(base, s.name);
            for (const part of raw.split(/[/()]/)) add(part, s.name);
        }
    }
    for (const [alias, name] of Object.entries(ALIASES)) index.set(keyOf(alias), name);
    return index;
};

const indexFor = (network) => {
    if (indexCache.network !== network) indexCache = { network, index: buildIndex(network) };
    return indexCache.index;
};

// ---------------------------------------------------------------- الأدوار (بداية/وجهة)
const ORIGIN_MARKERS = new Set(["من", "from", "مالـ"]);
const DEST_MARKERS = new Set(["الي", "لحد", "لغايه", "to", "into", "اروح", "روح", "رايح", "رايحه", "رايحين", "اوصل", "توصل", "يوصلني", "توصلني", "وصلني", "reach", "go", "get", "علي", "ناحيه", "عند"]);
const I_AM = new Set(["انا", "احنا", "i", "im", "i'm", "موجود", "واقف", "قاعد"]);

// متغيرات أول كلمة في الاسم: "للعتبه" = لـ + العتبه (وجهة)، "مالجيزه" = من الجيزه (بداية)، "والعتبه"، "بالمترو"
const variants = (token) => {
    const out = [{ text: token, role: null }];
    const push = (text, role) => text.length >= 2 && out.push({ text, role });
    if (token.startsWith("لل")) push("ال" + token.slice(2), "dest");
    if (token.startsWith("عال")) push(token.slice(1), "dest");
    if (token.startsWith("مال")) push(token.slice(1), "origin");
    if (token.startsWith("ل") && token.length >= 4) push(token.slice(1), "dest");
    if (token.startsWith("و") && token.length >= 4) push(token.slice(1), null);
    if (token.startsWith("بال")) push(token.slice(1), null);
    return out;
};

const levenshtein = (a, b) => {
    if (Math.abs(a.length - b.length) > 2) return 9;
    const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
        let prev = dp[0];
        dp[0] = i;
        for (let j = 1; j <= b.length; j++) {
            const tmp = dp[j];
            dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
            prev = tmp;
        }
    }
    return dp[b.length];
};

const roleBefore = (tokens, i) => {
    const prev = tokens[i - 1];
    const prev2 = tokens[i - 2];
    if (!prev) return null;
    if (ORIGIN_MARKERS.has(prev)) return "origin";
    // "انا في المعادي" / "انا ف المعادي" / "انا عند المعادي" = البداية
    if ((prev === "في" || prev === "ف" || prev === "عند" || prev === "at" || prev === "in") && I_AM.has(prev2)) return "origin";
    if (prev === "at" && (prev2 === "am" || prev2 === "im")) return "origin";
    if (DEST_MARKERS.has(prev)) return "dest";
    // "رايح على العتبه" / "عاوز اروح ل العتبه"
    if ((prev === "ل" || prev === "لل") && tokens[i]) return "dest";
    return null;
};

// بيرجع الأماكن اللي اتذكرت بالترتيب: { kind: station|favorite|here, name, favorite?, role, start, end, text }
export const extractPlaces = (text, network, favorites = [], { allowFuzzy = true } = {}) => {
    const tokens = normalize(text).split(" ").filter(Boolean);
    const index = indexFor(network);
    const favByKey = new Map();
    for (const f of favorites) {
        favByKey.set(keyOf(f.label), f);
    }
    // أسماء شائعة للبيت والشغل بالعربي والإنجليزي
    const favAlias = { "بيت": ["home", "البيت", "بيتي"], "home": ["home", "البيت", "بيتي"], "شغل": ["work", "الشغل", "شغلي"], "work": ["work", "الشغل", "شغلي"] };
    const findFavorite = (key) => {
        if (favByKey.has(key)) return favByKey.get(key);
        const k = key.replace(/ي$/, "");
        for (const alias of favAlias[k] ?? favAlias[key] ?? []) {
            const hit = favByKey.get(keyOf(alias));
            if (hit) return hit;
        }
        return null;
    };

    const found = [];
    const used = new Set();
    const take = (start, end, item) => {
        for (let k = start; k < end; k++) used.add(k);
        found.push({ ...item, start, end, text: tokens.slice(start, end).join(" ") });
    };

    for (let i = 0; i < tokens.length; i++) {
        if (used.has(i)) continue;
        // "مكاني" / "my location"
        if (HERE_WORDS.has(tokens[i]) || (tokens[i] === "my" && tokens[i + 1] === "location")) {
            take(i, tokens[i] === "my" ? i + 2 : i + 1, { kind: "here", role: roleBefore(tokens, i) });
            continue;
        }
        if (COMMAND_WORDS.has(tokens[i])) continue;
        let hit = null;
        for (let len = Math.min(5, tokens.length - i); len >= 1 && !hit; len--) {
            const rest = tokens.slice(i + 1, i + len);
            for (const v of variants(tokens[i])) {
                const key = keyOf([v.text, ...rest].join(" "));
                if (!key || key.length < 2) continue;
                const fav = findFavorite(key);
                if (fav) { hit = { len, item: { kind: "favorite", favorite: fav, name: fav.label, prefixRole: v.role } }; break; }
                const name = key.length >= 3 ? index.get(key) : null;
                if (name) { hit = { len, item: { kind: "station", name, prefixRole: v.role } }; break; }
            }
        }
        if (hit) {
            const role = hit.item.prefixRole ?? roleBefore(tokens, i);
            const { prefixRole, ...item } = hit.item;
            take(i, i + hit.len, { ...item, role });
        }
    }

    // تصحيح أخطاء الكتابة البسيطة ("العتبا" ، "attabah") لو مالقيناش وجهة
    if (allowFuzzy && !found.some((f) => f.role === "dest") && found.length < 2) {
        const keys = [...index.keys()];
        for (let i = 0; i < tokens.length; i++) {
            if (used.has(i) || STOP.has(tokens[i]) || COMMAND_WORDS.has(tokens[i])) continue;
            for (let len = Math.min(3, tokens.length - i); len >= 1; len--) {
                if ([...Array(len).keys()].some((k) => used.has(i + k))) continue;
                let best = null;
                for (const v of variants(tokens[i])) {
                    const key = keyOf([v.text, ...tokens.slice(i + 1, i + len)].join(" "));
                    if (key.length < 4) continue;
                    const maxDist = key.length >= 8 ? 2 : 1;
                    for (const k of keys) {
                        const d = levenshtein(key, k);
                        if (d <= maxDist && (!best || d < best.d)) best = { d, name: index.get(k), role: v.role };
                    }
                }
                if (best) {
                    take(i, i + len, { kind: "station", name: best.name, role: best.role ?? roleBefore(tokens, i), fuzzy: true });
                    break;
                }
            }
        }
        found.sort((a, b) => a.start - b.start);
    }
    return found;
};

// الأماكن -> { origin, destination }
export const assignPlaces = (places) => {
    let origin = places.find((p) => p.role === "origin") ?? null;
    let destination = places.find((p) => p.role === "dest" && p !== origin) ?? null;
    const free = places.filter((p) => p !== origin && p !== destination && !p.role);
    if (!destination && free.length) destination = free.pop();
    if (!origin && free.length) origin = free.shift();
    // "مكاني" كوجهة مش منطقي: يبقى البداية
    if (destination?.kind === "here" && !origin) [origin, destination] = [destination, null];
    return { origin, destination };
};

// ---------------------------------------------------------------- الوقت
const PM_WORDS = ["بالليل", "بليل", "مساء", "مساءا", "العصر", "عصر", "الضهر", "الظهر", "ضهر", "المغرب", "العشا", "pm", "evening", "night", "afternoon"];
const AM_WORDS = ["الصبح", "صباحا", "صباح", "الفجر", "بدري", "am", "morning"];

export const extractTime = (text, now = new Date()) => {
    const t = ` ${normalize(text)} `;
    let dayOffset = null;
    if (/ بعد بكره | بعد بكرا | day after tomorrow /.test(t)) dayOffset = 2;
    else if (/ بكره | بكرا | tomorrow /.test(t)) dayOffset = 1;
    else if (/ النهارده | النهاردا | انهارده | today | tonight /.test(t)) dayOffset = 0;

    // بعد ساعة / بعد ساعتين / بعد نص ساعة / بعد 20 دقيقة / in 2 hours
    let rel = null;
    let m;
    if ((m = t.match(/ (?:بعد|in) (\d{1,3}) ?(دقيقه|دقايق|دقائق|دقيقتين|min|mins|minutes|ساعه|ساعات|hour|hours) /))) {
        rel = Number(m[1]) * (/ساع|hour/.test(m[2]) ? 60 : 1);
    } else if (/ بعد ساعتين /.test(t)) rel = 120;
    else if (/ بعد ساعه ونص /.test(t)) rel = 90;
    else if (/ بعد نص ساعه | in half an hour /.test(t)) rel = 30;
    else if (/ بعد ربع ساعه /.test(t)) rel = 15;
    else if (/ بعد ساعه | in an hour | in one hour /.test(t)) rel = 60;
    if (rel !== null && dayOffset === null) {
        return { departAt: new Date(now.getTime() + rel * 60000), explicit: true };
    }

    let hour = null;
    let minute = 0;
    if ((m = t.match(/ (\d{1,2}):(\d{2}) /))) {
        hour = Number(m[1]);
        minute = Number(m[2]);
    } else if ((m = t.match(/ (?:الساعه|ساعه|at|around|on) (\d{1,2})(?: (ونص|وربع|الا ربع|الا ثلث|وثلث))? /))) {
        hour = Number(m[1]);
        minute = { "ونص": 30, "وربع": 15, "وثلث": 20, "الا ربع": -15, "الا ثلث": -20 }[m[2]] ?? 0;
    } else if ((m = t.match(/ (\d{1,2}) ?(am|pm) /))) {
        hour = Number(m[1]);
    }
    if (hour === null && dayOffset === null) return { departAt: null, explicit: false };

    const pm = PM_WORDS.some((w) => t.includes(` ${w} `));
    const am = AM_WORDS.some((w) => t.includes(` ${w} `));
    const target = new Date(now);
    target.setSeconds(0, 0);
    if (hour !== null) {
        if (hour > 23 || minute > 59) return { departAt: null, explicit: false };
        let h = hour;
        if (pm && h < 12) h += 12;
        else if (am && h === 12) h = 0;
        // من غير صبح/ليل: 1-6 غالباً بعد الضهر، 7-11 الصبح
        else if (!am && !pm && h >= 1 && h <= 6) h += 12;
        target.setHours(h, 0, 0, 0);
        target.setMinutes(minute);
    } else {
        // "بكرة" من غير ساعة = 8 الصبح
        target.setHours(8, 0, 0, 0);
    }
    if (dayOffset !== null) target.setDate(target.getDate() + dayOffset);
    else if (target < now) target.setDate(target.getDate() + 1); // الساعة عدّت النهارده = بكرة
    if (dayOffset === 0 && hour === null) return { departAt: null, explicit: false };
    return { departAt: target, explicit: true };
};

// ---------------------------------------------------------------- التفضيلات
const MODE_WORDS = [
    ["hsr", ["القطار السريع", "قطر سريع", "القطر السريع", "hsr", "high speed"]],
    ["lrt", ["القطار الخفيف", "القطر الخفيف", "lrt"]],
    ["brt", ["الاتوبيس الترددي", "الترددي", "brt"]],
    ["monorail", ["مونوريل", "المونوريل", "بالمونوريل", "monorail"]],
    ["metro", ["مترو", "المترو", "بالمترو", "metro", "subway"]],
    ["enr", ["القطر", "قطر", "القطار", "قطار", "بالقطر", "السكه الحديد", "train", "railway"]]
];
const NEGATIONS = ["من غير", "بلاش", "مش عاوز", "مش عايز", "مش عايزه", "مش عاوزه", "without", "no", "avoid", "not by", "بدون"];

export const extractPreferences = (text) => {
    const t = ` ${normalize(text)} `;
    const has = (words) => words.some((w) => t.includes(` ${w} `) || t.includes(` ${w}`));
    let objective = null;
    if (has(["ارخص", "رخيص", "اوفر", "الارخص", "cheap", "cheapest", "cheaper"])) objective = "cheapest";
    else if (has(["اسرع", "الاسرع", "بسرعه", "مستعجل", "مستعجله", "fast", "fastest", "faster", "quick", "quickest"])) objective = "fastest";
    else if (has(["اقل تحويلات", "اقل تحويل", "fewest transfers", "less transfers", "fewer transfers"])) objective = "fewest_transfers";

    let maxTransfers;
    if (has(["من غير تحويل", "من غير تحويلات", "بدون تحويل", "مباشر", "direct", "no transfers", "no transfer", "على طول"])) {
        maxTransfers = 0;
        objective ??= "fewest_transfers";
    }

    const preferred = [];
    const avoided = [];
    let remaining = t;
    for (const [mode, words] of MODE_WORDS) {
        for (const w of words) {
            const at = remaining.indexOf(` ${w} `);
            if (at < 0) continue;
            const before = remaining.slice(Math.max(0, at - 14), at);
            (NEGATIONS.some((n) => before.includes(n)) ? avoided : preferred).push(mode);
            remaining = remaining.replace(` ${w} `, " ");
            break;
        }
    }
    // "بالمترو" بس معناها تفضيل، مش منع الباقي
    return { objective, maxTransfers, preferredModes: [...new Set(preferred)], avoidedModes: [...new Set(avoided)] };
};

export const preferencesForAi = ({ objective, maxTransfers, preferredModes, avoidedModes }) => {
    const weights = {
        cheapest: { time_weight: 0.1, cost_weight: 0.8, transfer_weight: 0.1 },
        fastest: { time_weight: 0.8, cost_weight: 0.1, transfer_weight: 0.1 },
        fewest_transfers: { time_weight: 0.2, cost_weight: 0.1, transfer_weight: 0.7 }
    }[objective] ?? {};
    return {
        ...weights,
        ...(maxTransfers !== undefined && { max_transfers: maxTransfers }),
        ...(preferredModes?.length && { preferred_modes: preferredModes }),
        ...(avoidedModes?.length && { avoided_modes: avoidedModes })
    };
};

// ---------------------------------------------------------------- النية
const STOP = new Set(["من", "الي", "لحد", "to", "from", "عاوز", "عايز", "عايزه", "عاوزه", "انا", "اروح", "رايح", "في", "ف", "و", "يا", "please", "i", "want", "go", "the"]);

const ORDINALS = { "الاول": 1, "اول": 1, "الاولاني": 1, "واحد": 1, "first": 1, "one": 1,
    "التاني": 2, "الثاني": 2, "تاني": 2, "اتنين": 2, "second": 2, "two": 2,
    "التالت": 3, "الثالث": 3, "تالت": 3, "تلاته": 3, "third": 3, "three": 3,
    "الرابع": 4, "رابع": 4, "اربعه": 4, "fourth": 4, "four": 4,
    "الخامس": 5, "خامس": 5, "fifth": 5, "السادس": 6, "سادس": 6, "sixth": 6 };

const any = (t, words) => words.some((w) => t.includes(` ${w} `) || (!w.startsWith("ال") && /^[؀-ۿ]/.test(w) && t.includes(` ال${w} `)));

// اختيار اقتراح: "1" ، "احجز التاني" ، "رقم 3" ، "option 2" ، "الارخص"
export const extractChoice = (text) => {
    const t = ` ${normalize(text)} `;
    let m;
    if ((m = t.match(/ (?:رقم|option|number|no|#|اقتراح|الاقتراح) ?(\d{1,2}) /))) return { index: Number(m[1]) };
    const words = t.trim().split(" ");
    for (const w of words) if (ORDINALS[w]) return { index: ORDINALS[w] };
    // رقم لوحده أو مع "احجز" (مش ساعة)
    if (!/ (الساعه|ساعه|at|دقيقه|دقايق|ساعات|بعد|:)/.test(t) && (m = t.match(/ (\d{1,2}) /)) && (words.length <= 4 || any(t, ["احجز", "احجزلي", "book", "اختار", "خد"]))) {
        return { index: Number(m[1]) };
    }
    if (any(t, ["الارخص", "cheapest"])) return { label: "cheapest" };
    if (any(t, ["الاسرع", "fastest"])) return { label: "fastest" };
    if (any(t, ["اقل تحويلات", "fewest transfers"])) return { label: "fewest_transfers" };
    if (any(t, ["الانسب", "المقترح", "recommended", "best"])) return { label: "recommended" };
    return null;
};

export const extractPaymentSource = (text) => {
    const t = ` ${normalize(text)} `;
    if (any(t, ["محفظه", "المحفظه", "بالمحفظه", "رصيد", "الرصيد", "رصيدي", "wallet", "balance"])) return "wallet";
    if (any(t, ["كارت", "الكارت", "بالكارت", "فيزا", "بالفيزا", "الفيزا", "كريدت", "card", "visa", "mastercard", "ميزه"])) return "method";
    return null;
};

export const detectIntents = (text) => {
    const t = ` ${normalize(text)} `;
    return {
        greeting: any(t, ["اهلا", "اهلين", "السلام عليكم", "سلام عليكم", "هاي", "هالو", "مرحبا", "صباح الخير", "مساء الخير", "hello", "hi", "hey"]),
        thanks: any(t, ["شكرا", "متشكر", "متشكره", "تسلم", "تسلمي", "مرسي", "thanks", "thank you", "thx"]),
        help: any(t, ["مساعده", "ساعدني", "بتعمل ايه", "تعمل ايه", "تقدر تعمل ايه", "help", "what can you do"]),
        travel: any(t, ["اروح", "روح", "رايح", "رايحه", "اوصل", "يوصلني", "توصلني", "وصلني", "مشوار", "رحله", "طريق", "go", "going", "trip", "route", "get to", "travel", "مواصلات", "اركب"]),
        book: any(t, ["احجز", "احجزلي", "احجزها", "حجز", "book", "reserve"]),
        pay: any(t, ["ادفع", "دفع", "ادفعلي", "اخلص الدفع", "pay", "checkout"]),
        balance: any(t, ["رصيد", "رصيدي", "محفظتي", "المحفظه", "balance", "wallet"]),
        bookings: any(t, ["حجوزاتي", "حجزاتي", "رحلاتي", "حجوزات", "my bookings", "my trips", "bookings"]),
        ticket: any(t, ["التذكره", "تذكرتي", "تذكره", "التذاكر", "الكود", "qr", "باركود", "الباركود", "ticket", "my ticket", "pass"]),
        cancel: any(t, ["الغي", "الغيه", "الغيها", "الغاء", "كنسل", "cancel"]),
        yes: any(t, ["ايوه", "ايوا", "اه", "نعم", "تمام", "اكيد", "اوكي", "اوك", "موافق", "تاكيد", "اكد", "yes", "ok", "okay", "sure", "confirm", "yep"]),
        no: any(t, ["لا", "لاء", "لأ", "مش عاوز", "مش عايز", "خلاص", "no", "nope", "stop"]),
        faqRefund: any(t, ["استرجاع", "استرداد", "فلوسي ترجع", "ترجع الفلوس", "refund", "money back"]),
        faqHowQr: (any(t, ["ازاي", "how"]) && any(t, ["استخدم", "امسح", "البوابه", "بوابه", "use", "scan", "gate", "qr"])),
        faqPayMethods: any(t, ["طرق الدفع", "ادفع ازاي", "ازاي ادفع", "فودافون كاش", "payment methods", "how to pay"]),
        faqHold: any(t, ["مده الحجز", "الحجز بيفضل", "قبل ما يتلغي", "hold time"])
    };
};
