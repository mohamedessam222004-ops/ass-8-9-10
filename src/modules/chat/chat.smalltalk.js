// =====================================================================
// كلام عادي مع المساعد (من غير AI): "عامل ايه"، "مين عملك"، نكتة، شكر، زعل، سلام...
// وبدل رسالة "مش متأكد إني فهمت" فيه ردود ودودة بتتغير وبترجّع الكلام للمواصلات.
// =====================================================================
import { normalize } from "./chat.nlu.js";

export const TEAM = {
    ar: ["محمد عصام", "عمر عمرو", "سيف أحمد", "عبدالرحمن هاني"],
    en: ["Mohamed Essam", "Omar Amr", "Saif Ahmed", "Abdelrahman Hany"],
    supervisorAr: "د. أحمد صلاح",
    supervisorEn: "Dr. Ahmed Salah"
};
const joinAr = (list) => (list.length > 1 ? `${list.slice(0, -1).join("، ")} و${list[list.length - 1]}` : list[0]);
const joinEn = (list) => (list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}` : list[0]);

const tr = (lang, ar, en) => (lang === "en" ? en : ar);
const pick = (list, state, key) => {
    // a different reply from last time
    let i = Math.floor(Math.random() * list.length);
    if (list.length > 1 && state && state[key] === i) i = (i + 1) % list.length;
    if (state) state[key] = i;
    return list[i];
};

const clean = (text) => ` ${normalize(String(text ?? "").replace(/[؟،؛«»!?.,]/g, " "))} `;
const has = (t, phrases) => phrases.some((p) => t.includes(` ${normalize(p)} `));
const words = (t) => t.trim().split(" ").filter(Boolean).length;

const HOW_ARE_YOU = ["عامل ايه", "عامل اي", "عامله ايه", "عاملين ايه", "ازيك", "ازيكو", "ازيكم", "اخبارك", "اخبارك ايه", "ايه الاخبار", "كيفك", "كيف حالك", "شلونك", "انت كويس", "انت تمام", "عامل ايه النهارده",
    "how are you", "how r u", "how are u", "hows it going", "how s it going", "how is it going", "how you doing", "whats up", "what s up", "sup"];
const WHO_MADE = ["مين عملك", "مين عاملك", "مين اللي عملك", "مين اللي عاملك", "مين صممك", "مين اللي صممك", "مين برمجك", "مين اللي برمجك", "مين طورك", "مين اللي طورك", "مين مطورك", "مين صنعك", "مين المطور", "مين المطورين",
    "مين عمل التطبيق", "مين عمل الموقع", "مين عمل البرنامج", "مين عمل المشروع", "مين صاحب التطبيق", "مين صاحب الموقع", "مين صاحب المشروع", "مين ورا التطبيق", "مين الفريق", "مين التيم", "فريق العمل", "التيم",
    "who made you", "who created you", "who built you", "who developed you", "who programmed you", "who designed you", "your developers", "your developer", "who made this app", "who made this", "who is behind", "your team", "your creators", "your creator"];
const SUPERVISOR = ["مين المشرف", "المشرف", "الدكتور المشرف", "مين الدكتور", "تحت اشراف", "اشراف مين", "supervisor", "who supervised", "your supervisor"];
const WHO_ARE_YOU = ["انت مين", "مين انت", "اسمك ايه", "ايه اسمك", "انت ايه", "عرفني بنفسك", "who are you", "what is your name", "whats your name", "your name", "what are you", "introduce yourself"];
const ARE_YOU_BOT = ["انت روبوت", "انت بوت", "انت بني ادم", "انت انسان", "انت حقيقي", "انت ذكاء اصطناعي", "are you human", "are you a bot", "are you a robot", "are you real", "are you ai"];
const JOKE = ["نكته", "قولي نكته", "قول نكته", "احكيلي نكته", "ضحكني", "joke", "tell me a joke", "make me laugh"];
const COMPLIMENT = ["بحبك", "حبيبي", "انت جامد", "انت شاطر", "شاطر", "جامد", "حلو", "جميل", "عظيم", "برافو", "تحفه", "انت جميل", "love you", "i love you", "you are great", "youre great", "you re great", "good bot", "awesome", "nice", "great job", "well done", "amazing", "cool"];
const INSULT = ["غبي", "حمار", "فاشل", "انت غبي", "مش فاهم حاجه", "stupid", "dumb", "useless", "idiot", "you suck"];
const BYE = ["باي", "مع السلامه", "تصبح علي خير", "تصبحي علي خير", "اشوفك", "سلام", "bye", "goodbye", "good bye", "see you", "good night", "see ya"];
const GOOD = ["الحمد لله", "الحمدلله", "تمام", "كويس", "كويسه", "بخير", "زي الفل", "فل", "تمام الحمد لله", "اهو", "ماشي الحال", "good", "fine", "great", "ok", "okay", "not bad", "well", "im good", "i m good", "im fine", "i m fine", "all good"];
const BAD = ["تعبان", "تعبانه", "زهقان", "زهقانه", "مضايق", "مضايقه", "مش كويس", "مش تمام", "وحش", "حزين", "حزينه", "مخنوق", "مخنوقه", "متضايق", "sad", "tired", "bad", "not good", "not well", "bored", "upset"];
const TIME = ["الساعه كام", "الساعه كام دلوقتي", "كام الساعه", "what time is it", "current time", "the time"];
const DATE = ["النهارده كام", "تاريخ النهارده", "النهارده ايه", "النهارده يوم ايه", "انهي يوم النهارده", "what day is it", "whats the date", "what is the date", "todays date", "today s date"];
const AGE = ["عندك كام سنه", "سنك كام", "عمرك كام", "how old are you"];
const FROM = ["انت منين", "where are you from"];

const JOKES_AR = [
    "واحد سأل سواق الميكروباص: هتروح التحرير؟ قاله: لأ هقف هنا وأستناك تيجي 😂 عشان كده أنا بقولك الطريق قبل ما تنزل!",
    "مرة واحد ركب المترو غلط من حلوان، فضل لحد المرج وهو بيقول: أكيد الدنيا لفّت 😄 قولي رايح فين وأنا مش هسيبك تتوه.",
    "مرة واحد استنى الأتوبيس ساعتين، ولما جه قاله: انت جيت بدري ليه؟ 😅 معايا مش هتستنى كتير."
];
const JOKES_EN = [
    "Why did the bus stop? Because it was tired of running late 😄",
    "I told a metro train a joke. It didn't get it, it was on a different line 😂",
    "Why don't trains ever get lost? They always stay on track 🚆"
];

const FALLBACK_AR = [
    "هممم، الصراحة دي مش من الحاجات اللي أعرفها 😅 أنا شاطر أكتر في المواصلات. رايح فين النهارده؟ قولي وأنا أظبطلك أحسن طريق.",
    "سؤال حلو! بس أنا لسه متخصص في المواصلات والحجز 🚇 لو عندك مشوار قولي رايح فين ومنين، أو اسألني عن التذاكر والمحفظة.",
    "معلش، دي مش في إيدي 🙏 بس لو محتاج تروح مكان اكتبلي مثلاً «عاوز اروح العتبة من حلوان» وأنا أكمّل معاك.",
    "حلو الكلام ده 😄 بس خليني أفيدك في اللي بعرفه: قولي وجهتك وأنا أجيبلك الأسرع والأرخص.",
];
const FALLBACK_EN = [
    "Hmm, that's not something I know much about 😅 I'm best with getting around. Where are you heading today?",
    "Good question! I'm still a transport specialist 🚇 Tell me where you want to go, or ask me about tickets and your wallet.",
    "Sorry, that one is outside what I can do 🙏 But if you need to go somewhere, try \"I want to go to Attaba from Helwan\".",
    "Nice! Let me help with what I do best: tell me your destination and I'll find the fastest and cheapest way.",
];

const cairoNow = (lang, opts) =>
    new Date().toLocaleString(lang === "en" ? "en-GB" : "ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", ...opts });

// returns { id, text, keep } or null. state.smalltalk remembers "I asked how you are"
export const smallTalk = (text, lang, state = {}) => {
    const t = clean(text);
    const n = words(t);
    const asked = state.smalltalk === "asked_how";
    state.smalltalk = null;

    // answer to "وانت عامل إيه؟"
    if (asked && n <= 6) {
        if (has(t, BAD)) return { id: "mood_bad", text: tr(lang,
            "ألف سلامة عليك 💙 ربنا يفرّجها. لو محتاج تغيّر جو قولي على مكان تحب تروحه وأنا أظبطلك الطريق.",
            "Sorry to hear that 💙 I hope your day gets better. If a change of scene helps, tell me where you'd like to go.") };
        if (has(t, GOOD)) return { id: "mood_good", text: tr(lang,
            pick(["الحمد لله، يا رب دايماً 😊 رايح فين النهارده؟", "يا رب دايماً بخير 🙌 عندك مشوار النهارده؟", "حلو أوي 😄 قولي لو محتاج أظبطلك رحلة."], state, "lastGood"),
            pick(["Glad to hear it 😊 Where are you heading today?", "Great 🙌 Any trips today?"], state, "lastGood")) };
    }

    if (has(t, WHO_MADE)) return { id: "who_made", text: tr(lang,
        `أنا اتعملت كمشروع تخرج على إيد فريق ARRIVE: ${joinAr(TEAM.ar)} 👨‍💻، تحت إشراف ${TEAM.supervisorAr}. وأنا هنا عشان أسهّل عليك مشاويرك 😊`,
        `I was built as a graduation project by the ARRIVE team: ${joinEn(TEAM.en)} 👨‍💻, supervised by ${TEAM.supervisorEn}. I'm here to make your trips easier 😊`) };
    if (has(t, SUPERVISOR)) return { id: "supervisor", text: tr(lang,
        `المشروع تحت إشراف ${TEAM.supervisorAr}، والفريق: ${joinAr(TEAM.ar)}.`,
        `The project is supervised by ${TEAM.supervisorEn}. The team: ${joinEn(TEAM.en)}.`) };
    if (has(t, ARE_YOU_BOT)) return { id: "are_you_bot", text: tr(lang,
        "أنا مساعد ذكي (بوت) 🤖 مش بني آدم، بس بحاول أبقى صاحبك في المشاوير 😄",
        "I'm a smart assistant (a bot) 🤖, not a human, but I try to be a good travel buddy 😄") };
    if (has(t, HOW_ARE_YOU)) {
        state.smalltalk = "asked_how";
        return { id: "how_are_you", text: tr(lang,
            pick(["أنا تمام الحمد لله 😊 وانت عامل إيه؟", "زي الفل 🙌 انت أخبارك إيه؟", "الحمد لله كويس، وجاهز أساعدك 😄 وانت عامل إيه النهارده؟"], state, "lastHow"),
            pick(["I'm doing great, thanks 😊 How are you?", "All good here 🙌 How about you?"], state, "lastHow")) };
    }
    if (has(t, WHO_ARE_YOU)) return { id: "who_are_you", text: tr(lang,
        "أنا مساعد ARRIVE 🤖، صاحبك في المواصلات في مصر. أقدر أجيبلك أحسن طريق، وأحجزلك وأدفع، وأوريك تذكرتك ورصيدك. وكمان نقدر ندردش شوية 😄",
        "I'm the ARRIVE assistant 🤖, your travel buddy in Egypt. I find the best routes, book and pay, and show your ticket and balance. And we can chat a bit too 😄") };
    if (has(t, JOKE)) return { id: "joke", text: tr(lang, pick(JOKES_AR, state, "lastJoke"), pick(JOKES_EN, state, "lastJoke")) };
    if (/^ (ه){3,} $/.test(t) || /^ (ه ){2,}ه $/.test(t) || has(t, ["لول", "lol", "haha", "hahaha", "lmao"]) && n <= 3) return { id: "laugh", text: tr(lang,
        "😂 يا رب دايماً مبسوط!", "😂 Glad you're having fun!") };
    if (has(t, TIME)) return { id: "time", text: tr(lang,
        `الساعة دلوقتي ${cairoNow(lang, { hour: "numeric", minute: "2-digit" })} بتوقيت القاهرة ⏰`,
        `It's ${cairoNow(lang, { hour: "numeric", minute: "2-digit" })} in Cairo ⏰`) };
    if (has(t, DATE)) return { id: "date", text: tr(lang,
        `النهارده ${cairoNow(lang, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} 📅`,
        `Today is ${cairoNow(lang, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} 📅`) };
    if (has(t, AGE)) return { id: "age", text: tr(lang,
        "أنا لسه صغير 😄 اتولدت سنة 2026 كمشروع تخرج، بس بتعلّم بسرعة!", "I'm still young 😄 I was born in 2026 as a graduation project, but I learn fast!") };
    if (has(t, FROM)) return { id: "from", text: tr(lang,
        "أنا من مصر 🇪🇬 ومتخصص في مواصلات القاهرة والسكة الحديد.", "I'm from Egypt 🇪🇬 and I specialise in Cairo transport and the railways.") };
    if (has(t, INSULT) && n <= 6) return { id: "insult", text: tr(lang,
        "معلش لو ما فهمتكش 🙏 جرّب تقولي رايح فين ومنين، وأنا هعمل كل اللي أقدر عليه.",
        "Sorry if I didn't get it 🙏 Tell me where you're going and from where, and I'll do my best.") };
    if (has(t, BAD) && n <= 6) return { id: "mood_bad", text: tr(lang,
        "ألف سلامة عليك 💙 لو تحب تخرج تغيّر جو، قولي على مكان وأنا أظبطلك الطريق.",
        "Sorry you're feeling that way 💙 If you'd like to get out for a bit, tell me a place and I'll plan the way.") };
    if (has(t, COMPLIMENT) && n <= 5) return { id: "compliment", text: tr(lang,
        pick(["ميرسي جداً 😊 ده من ذوقك!", "تسلم يا جميل 🙏 أنا في الخدمة دايماً.", "كلامك ده بيفرّحني 😄 أي مشوار تحتاجه أنا موجود."], state, "lastNice"),
        pick(["Thank you so much 😊", "You're too kind 🙏 Always here to help."], state, "lastNice")) };
    if (has(t, BYE) && !t.includes(" عليكم ") && n <= 6) return { id: "bye", text: tr(lang,
        pick(["مع السلامة 👋 رحلة سعيدة!", "في رعاية الله 🙌 لو احتجت أي مشوار أنا هنا.", "باي باي 👋 خلّي بالك من نفسك!"], state, "lastBye"),
        pick(["Bye 👋 Have a great trip!", "Take care 🙌 I'm here whenever you need a ride."], state, "lastBye")) };
    return null;
};

// replaces "I'm not sure I understood": friendly, different each time, back to what the assistant does
export const conversationalFallback = (lang, state = {}) => tr(lang, pick(FALLBACK_AR, state, "lastFallback"), pick(FALLBACK_EN, state, "lastFallback"));

export const greetingReply = (lang, state = {}) => {
    state.smalltalk = "asked_how";
    return tr(lang,
        pick(["أهلاً بيك! 👋 أنا مساعد ARRIVE. عامل إيه النهارده؟", "أهلاً وسهلاً 😊 نورت! أخبارك إيه؟ ولو عندك مشوار قولي رايح فين.", "يا أهلاً 👋 عامل إيه؟ أنا جاهز أظبطلك أي رحلة."], state, "lastHi"),
        pick(["Hi there! 👋 I'm the ARRIVE assistant. How are you today?", "Hello 😊 How are you? If you have a trip, tell me where you're going."], state, "lastHi"));
};
