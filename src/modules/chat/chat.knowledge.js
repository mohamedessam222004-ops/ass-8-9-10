// What the assistant knows about ARRIVE itself: how the website and the app work, step by step.
// APP_GUIDE goes into the smart assistant's system prompt (fixed text, so prompt caching keeps working);
// HELP_TOPICS answer the same questions in the rule-based assistant (when the smart one is off or down).
// Keep both in step with the pages in web/arrive-local when a flow changes.
import {
    BOOKING_HOLD_MINUTES, LOYALTY_POINTS_PER_TICKET, LOYALTY_REDEEM_POINTS,
    TOPUP_MAX_AMOUNT, TOPUP_MIN_AMOUNT
} from "../config.js";
import { RAIL_STATIONS, RAIL_TRAINS, RAIL_TYPES } from "../rail/rail.data.js";
import { normalize } from "./chat.nlu.js";

const SITE = "https://arrive-eg.duckdns.org";
const usedTypes = [...new Set(RAIL_TRAINS.map((t) => t.type))].map((t) => RAIL_TYPES[t]);
const railStationsEn = Object.values(RAIL_STATIONS).map((s) => s.name).join(", ");
const railStationsAr = Object.values(RAIL_STATIONS).map((s) => s.nameAr).join("، ");
const REWARD_EGP = 10;

export const APP_GUIDE = `ARRIVE APP GUIDE (the website ${SITE} and the Android app work the same way)

What ARRIVE is: one app for public transport in Egypt. You say where you want to go, it finds the best door-to-door routes over Cairo Metro lines 1-3, the Monorail, the LRT, the BRT, ENR trains and the High-Speed Rail, then you book and pay once and get ONE QR code for the whole journey. It also sells ENR (Egyptian National Railways) train tickets with a chosen class and seat, has a wallet, reward points, notifications, and this assistant.

Pages (names as they appear in the menu): Home, Services, Plan a Trip, Train Tickets, Ask the Assistant, My Tickets (My Trips), Wallet & Payments, My Profile, Download the app. Staff only: Station Gate (checks passenger QR codes) and Station QR.

Create an account (Sign Up): full name, email, mobile number and a password of 8+ characters with an uppercase letter, a lowercase letter, a number and a special character, then "Create Account"; it then sends you to Sign In. Or "Continue with Google" (website only) with no password.
Sign in: email + password on the Sign In page ("Remember me" keeps you signed in), or Google on the website. The Android app signs in with email and password only (Google sign-in works on the website only). Too many wrong passwords lock sign-in for a short while.
Forgot password: Sign In page -> "Forgot password?" -> enter the account email -> a 6-digit code arrives by email (check spam, or "Resend code") -> enter it -> choose the new password. Google accounts just use the Google button. There is no separate "change password" screen: use "Forgot password?" to set a new one.
Sign out: Account menu (top right) -> Sign out.
Complete your profile (once, before the first booking): step 1 full name as on the national ID, date of birth, 14-digit national ID, mobile number; step 2 a payment method (card, or a mobile wallet: Vodafone Cash, Orange Cash, e& money, WE Pay, InstaPay). The national ID is encrypted and only its last 4 digits are ever shown. Date of birth and national ID cannot be changed later from the app.
My Profile: change photo (take or upload), full name and mobile number. The sign-in email cannot be changed. "Delete my account" erases personal data for good (needs your password and typing DELETE); past payments are kept without your name as the law requires.

Plan and book a trip on the website/app (Plan a Trip): 1) From and To: type a station or any place, tap 📍 for your location, or tap the map; 2) When: leave now or choose a time; 3) priority: Fastest, Cheapest or Fewest transfers; 4) "Find routes", pick a route (price, departure, arrival, transfers shown); 5) pay with the ARRIVE wallet, a saved method, a new card or a mobile wallet. You get one QR code for the whole journey in My Tickets. It opens 30 minutes before the first departure; scan it once at the entry gate of the first station and once at the exit gate of the final station; no scan is needed when you change lines. Or just ask this assistant: it plans, books and pays inside the chat.
A booking waiting for payment is held for ${BOOKING_HOLD_MINUTES} minutes, then it is cancelled automatically. A paid booking can be cancelled at any time, as long as the passenger has not entered the gate with its QR; the money goes back to the wallet instantly and the QR stops working at once.

Train tickets (Train Tickets page, ENR): 1) one way or round trip, from, to, date (and return date), passengers (1-6), class, optional train number; 2) choose a train and class for each direction (times, duration, distance, price, free seats); 3) pick a seat for every passenger on the coach map; 4) "Book and pay" -> payment -> one QR. Sales close 15 minutes before the train leaves the passenger's station. Stations on sale: ${railStationsEn}. Train types: ${usedTypes.map((t) => `${t.name} (${t.nameAr})`).join(", ")}. Talgo/VIP/Spanish/French trains have first and second class A/C; Russian A/C trains are third class A/C; Russian ventilated trains are third class without A/C; Abu El Hol is second class A/C; sleeper trains have 2-berth cabins (sleeper prices are estimates). Link with stations filled in: ${SITE}/rail.html?from=CAI&to=ASW (station codes: ${Object.keys(RAIL_STATIONS).join(", ")}).

Wallet & Payments: top up with EGP 50/100/200/500 or any amount from ${TOPUP_MIN_AMOUNT} to ${TOPUP_MAX_AMOUNT}, paid by a saved method, a new card (Visa/Mastercard/Meeza) or a mobile wallet. Pay trips from the wallet in one tap. Cards are turned into a secure token: ARRIVE keeps only the card type and last 4 digits. Saved payment methods and recent activity are on the same page.
Reward points: every ticket = ${LOYALTY_POINTS_PER_TICKET} points; every ${LOYALTY_REDEEM_POINTS} points = EGP ${REWARD_EGP} added to the wallet automatically.
Notifications: the bell at the top shows booking, payment and cancellation updates.
Android app: ${SITE}/download.html -> "Download for Android" (ARRIVE.apk, Android 7+); allow installing from this source if Android asks. On iPhone use the website in Safari, it has everything the app has.
Things ARRIVE does NOT have (say so honestly if asked): booking for public CTA buses, microbuses, taxis/Uber/Careem, intercity coaches, flights or ferries (recommend them as advice only); an iPhone app; a change-email screen.`;

// ---------------------------------------------------------------- rule-based answers
// Each topic matches when every group has at least one phrase in the message (phrases are normalized like the message).
const T = (id, groups, ar, en) => ({ id, groups: groups.map((g) => g.map((w) => ` ${normalize(w)} `)), ar, en });
const APPWORDS = ["arrive", "اريف", "ارايف", "التطبيق", "تطبيق", "الابلكيشن", "ابلكيشن", "البرنامج", "برنامج", "الموقع", "الويب سايت", "ويب سايت", "السيستم", "app", "website", "application", "site"];

const trainTypesAr = usedTypes.map((t) => t.nameAr).join("، ");
const trainTypesEn = usedTypes.map((t) => t.name).join(", ");

export const HELP_TOPICS = [
    T("how_to_use", [["ازاي استخدم", "ازاى استخدم", "استخدم ازاي", "استخدمه ازاي", "استعمل ازاي", "ازاي استعمل", "طريقه الاستخدام", "طريقه استخدام", "بيشتغل ازاي", "يشتغل ازاي", "شغال ازاي", "اتعامل ازاي", "ازاي اتعامل", "اشرحلي", "اشرح لي", "شرح الموقع", "شرح التطبيق", "دليل", "ابدا منين", "ابدأ منين", "اعمل ايه الاول", "how to use", "how do i use", "how does it work", "how it works", "guide me", "getting started", "where do i start"]],
        `إزاي تستخدم ARRIVE (الموقع والتطبيق نفس الخطوات):\n1. اعمل حساب من "Sign Up" (أو ادخل بجوجل على الموقع)، وسجّل دخول\n2. أول مرة: كمّل بياناتك (الاسم، تاريخ الميلاد، الرقم القومي) وضيف طريقة دفع\n3. اشحن المحفظة من "Wallet & Payments" لو عاوز تدفع بضغطة\n4. احجز رحلة من "Plan a Trip": اكتب من فين ولفين، اختار الطريق، وادفع\n5. أو احجز قطر سكة حديد من "Train Tickets" بالدرجة والكرسي\n6. تذكرتك (QR واحد للرحلة كلها) في "My Tickets"، امسحها على بوابة الدخول والخروج\n7. أو ببساطة اكتبلي هنا "عاوز اروح ..." وأنا أحجزلك من الشات.\nاسألني عن أي خطوة فيهم وأشرحهالك بالتفصيل.`,
        `How to use ARRIVE (website and app work the same):\n1. Create an account on "Sign Up" (or Google on the website) and sign in\n2. First time: complete your details (name, date of birth, national ID) and add a payment method\n3. Top up your wallet on "Wallet & Payments" to pay in one tap\n4. Book a trip on "Plan a Trip": from, to, pick a route, pay\n5. Or book an ENR train on "Train Tickets" with your class and seat\n6. Your ticket (one QR for the whole trip) is in "My Tickets"; scan it at the entry and exit gates\n7. Or just tell me here "I want to go to ..." and I'll book it in the chat.\nAsk me about any step for details.`),
    T("qr_use", [["qr", "الكود", "الباركود", "باركود", "التذكره", "تذكره", "تذكرتي"], ["ازاي استخدم", "استخدم", "امسح", "البوابه", "بوابه", "بتفتح امتي", "تفتح امتي", "بيفتح امتي", "يفتح امتي", "بيشتغل امتي", "امتي يفتح", "use", "scan", "gate", "how", "when does it open"]],
        `الـ QR بتاع رحلتك:\n• هتلاقيه في "My Tickets" بعد الدفع، كود واحد للرحلة كلها\n• بيفتح قبل أول ميعاد بنص ساعة\n• امسحه مرة على بوابة الدخول في أول محطة، ولما توصل امسحه على بوابة الخروج في آخر محطة\n• لما تغيّر من خط لخط في النص مش محتاج تعمل سكان\n• تقدر تحفظه صورة أو تطبعه من نفس الصفحة.`,
        `Your trip QR:\n• It's in "My Tickets" after payment: one code for the whole trip\n• It opens 30 minutes before the first departure\n• Scan it once at the entry gate of your first station and once at the exit gate of your final station\n• No scan when you change lines in between\n• You can save it as an image or print it from the same page.`),
    T("about", [APPWORDS, ["بيعمل ايه", "بتعمل ايه", "يعمل ايه", "بيقدم ايه", "ايه هو", "ايه ده", "مميزات", "فايدته", "خدمات", "what is", "what does", "features", "about", "do"]],
        `ARRIVE تطبيق وموقع للمواصلات في مصر:\n• تقولّه رايح فين، يجيبلك أحسن طريق بالمترو والمونوريل والقطار الخفيف والأتوبيس الترددي والقطارات والقطار السريع\n• تحجز وتدفع مرة واحدة وتاخد QR واحد للرحلة كلها\n• تحجز قطارات السكة الحديد بالدرجة والكرسي (تالجو، VIP، إسباني، روسي، نوم...)\n• محفظة تشحنها وتدفع منها، ونقاط مكافآت بتتحول فلوس\n• إشعارات بكل حجز ودفع، وأنا المساعد تسألني في أي حاجة.\nجرّب: "عاوز اروح العتبة".`,
        `ARRIVE is a public-transport app for Egypt:\n• tell it where you're going and it finds the best route by metro, monorail, LRT, BRT, trains and high-speed rail\n• book and pay once and get one QR code for the whole journey\n• book ENR train seats by class (Talgo, VIP, Spanish, Russian, sleeper...)\n• a wallet, reward points, notifications, and me, the assistant.\nTry: "I want to go to Attaba".`),
    T("forgot_password", [["نسيت الباسورد", "نسيت الباسوورد", "نسيت كلمه السر", "نسيت كلمه المرور", "نسيت الباس", "نسيت الرقم السري", "forgot password", "forgot my password", "reset password", "reset my password", "اغير الباسورد", "تغيير الباسورد", "غير الباسورد", "اغير كلمه السر", "change password", "change my password", "new password"]],
        `لو نسيت الباسورد أو عاوز تغيّره:\n• من صفحة تسجيل الدخول دوس "Forgot password?"\n• اكتب إيميل حسابك، هيوصلك كود من 6 أرقام (بص في الـ Spam لو مجاش، أو دوس Resend code)\n• اكتب الكود، وبعدين اختار الباسورد الجديد.\nلو حسابك بجوجل، ادخل بزرار جوجل على طول.`,
        `Forgot or want to change your password?\n• On the Sign In page tap "Forgot password?"\n• Enter your account email; a 6-digit code arrives (check spam, or tap Resend code)\n• Enter the code, then choose a new password.\nGoogle accounts just use the Google button.`),
    T("signup", [["اعمل حساب", "حساب جديد", "اسجل حساب", "اتسجل", "انشاء حساب", "انشئ حساب", "اعمل اكونت", "اكونت جديد", "تسجيل حساب", "تسجيل جديد", "sign up", "signup", "register", "create an account", "create account", "new account", "اشترك"]],
        `عشان تعمل حساب:\n• ادخل على "Sign Up"\n• اكتب اسمك وإيميلك ورقم موبايلك وباسورد قوي (8 حروف على الأقل فيه حرف كبير وحرف صغير ورقم ورمز)\n• دوس "Create Account" وبعدها سجّل دخول.\nأو دوس زرار جوجل وادخل بحساب Gmail من غير باسورد (على الموقع).\nقبل أول حجز هنطلب منك مرة واحدة تكمّل بياناتك وطريقة دفع.`,
        `To create an account:\n• Open "Sign Up"\n• Enter your name, email, mobile number and a strong password (8+ characters with upper and lower case, a number and a symbol)\n• Tap "Create Account", then sign in.\nOr use the Google button (website) with no password.\nBefore your first booking you complete your profile once.`),
    T("login", [["تسجيل دخول", "تسجيل الدخول", "سجل دخول", "اسجل دخول", "اعمل دخول", "ادخل علي حسابي", "ادخل حسابي", "ادخل الحساب", "مش عارف ادخل", "مش قادر ادخل", "login", "log in", "sign in", "signin", "can't log in", "cant log in"]],
        `تسجيل الدخول:\n• ادخل على "Sign In"\n• اكتب الإيميل والباسورد ودوس "Sign In" (علّم Remember me لو عاوز تفضل داخل)\n• لو عامل الحساب بجوجل، ادخل بزرار جوجل (على الموقع؛ التطبيق بالإيميل والباسورد بس).\nلو نسيت الباسورد دوس "Forgot password?". ولو غلطت في الباسورد كذا مرة، الدخول بيتقفل شوية للأمان، استنى وجرّب تاني.`,
        `Signing in:\n• Open "Sign In"\n• Enter your email and password and tap "Sign In" (tick Remember me to stay signed in)\n• Google accounts use the Google button (website; the app uses email and password).\nForgot it? Tap "Forgot password?". Too many wrong tries lock sign-in for a short while.`),
    T("logout", [["تسجيل خروج", "تسجيل الخروج", "اسجل خروج", "اخرج من الحساب", "اخرج من حسابي", "logout", "log out", "sign out"]],
        `عشان تخرج: افتح قايمة Account فوق على اليمين ودوس Sign out.`,
        `To sign out: open the Account menu at the top right and tap Sign out.`),
    T("delete_account", [["امسح حسابي", "احذف حسابي", "الغي حسابي", "مسح الحساب", "حذف الحساب", "delete my account", "delete account", "remove my account"]],
        `من صفحة My Profile تحت خالص: "Delete my account". هتكتب الباسورد وكلمة DELETE. ده بيمسح بياناتك وصورتك وأماكنك المحفوظة وكروتك ومحادثاتك نهائي، والحجوزات اللي مش مدفوعة بتتلغي. المدفوعات القديمة بتفضل من غير اسمك زي ما القانون بيطلب.`,
        `My Profile -> "Delete my account" at the bottom. Enter your password and type DELETE. Your details, photo, saved places, cards and chats are erased for good and unpaid bookings are cancelled. Past payments are kept without your name, as the law requires.`),
    T("profile", [["البروفايل", "بروفايل", "الملف الشخصي", "بياناتي", "اكمل بياناتي", "اكمل البيانات", "الرقم القومي", "رقم قومي", "اغير اسمي", "اغير رقمي", "اغير رقم الموبايل", "صوره البروفايل", "الصوره الشخصيه", "اغير الصوره", "اغير الايميل", "profile", "national id", "complete my profile", "my details", "change my name", "change my phone", "profile photo", "change email"]],
        `بياناتك:\n• قبل أول حجز بتكمّل بياناتك مرة واحدة: الاسم زي البطاقة، تاريخ الميلاد، الرقم القومي (14 رقم)، الموبايل، وبعدين طريقة دفع (كارت أو محفظة موبايل).\n• الرقم القومي متشفّر ومبيظهرش منه غير آخر 4 أرقام.\n• من My Profile تقدر تغيّر صورتك واسمك ورقم موبايلك. الإيميل وتاريخ الميلاد والرقم القومي مبيتغيروش من التطبيق.`,
        `Your profile:\n• Before the first booking you complete it once: name as on your ID, date of birth, 14-digit national ID, mobile, then a payment method.\n• The national ID is encrypted; only its last 4 digits are shown.\n• In My Profile you can change your photo, name and mobile number. Email, date of birth and national ID can't be changed in the app.`),
    T("train_types", [["تالجو", "talgo", "اسباني", "روسي", "فرنساوي", "بريميوم", "ابو الهول", "قطر النوم", "قطار النوم", "عربيه نوم", "انواع القطارات", "انواع القطر", "نوع القطر", "نوع القطار", "درجات القطر", "درجات القطار", "train types", "types of trains", "sleeper", "train classes"]],
        `أنواع القطارات اللي بنحجزها: ${trainTypesAr}.\n• تالجو وVIP والإسباني والفرنساوي: أولى وثانية مكيفة\n• أبو الهول: ثانية مكيفة\n• الروسي المكيف: ثالثة مكيفة، والروسي التهوية: ثالثة من غير تكييف\n• النوم: كابينة سريرين.\nتقدر تختار النوع والدرجة والكرسي من صفحة حجز القطارات.`,
        `Train types we sell: ${trainTypesEn}.\n• Talgo, VIP, Spanish and French: first and second class A/C\n• Abu El Hol: second class A/C\n• Russian A/C: third class A/C; Russian ventilated: third class without A/C\n• Sleeper: 2-berth cabins.\nPick the type, class and seat on the Train Tickets page.`),
    T("train_booking", [["قطر", "القطر", "قطار", "القطار", "القطارات", "قطارات", "سكه حديد", "السكه الحديد", "تذكره قطر", "تذكره قطار", "احجز قطر", "احجز قطار", "train", "trains", "railway", "enr", "book a train", "train ticket", "train tickets", "train booking"], ["احجز", "حجز", "اقطع", "تذكره", "تذاكر", "ازاي", "كيف", "درجه", "كرسي", "مقعد", "مواعيد", "ميعاد", "book", "ticket", "how", "seat", "timetable", "schedule"]],
        `حجز قطارات السكة الحديد من صفحة "Train Tickets":\n1. اختار ذهاب بس أو ذهاب وعودة، محطة القيام والوصول، التاريخ، عدد الركاب (لحد 6)، والدرجة أو رقم القطر لو عاوز\n2. اختار القطر والدرجة (هتشوف الميعاد والمدة والسعر والكراسي الفاضية)\n3. اختار كرسي لكل راكب من خريطة العربية\n4. دوس احجز وادفع، وهتاخد QR للرحلة.\nالحجز بيقفل قبل قيام القطر من محطتك بربع ساعة. المحطات: ${railStationsAr}.\nأو قولي "من القاهرة لأسوان بكرة" وأنا أطلعلك الطرق.`,
        `ENR train tickets are on the "Train Tickets" page:\n1. Choose one way or round trip, from, to, date, passengers (up to 6), and a class or train number if you like\n2. Pick a train and class (time, duration, price and free seats are shown)\n3. Pick a seat for each passenger on the coach map\n4. Book and pay to get your QR.\nSales close 15 minutes before the train leaves your station. Stations: ${railStationsEn}.`),
    T("how_to_book", [["احجز ازاي", "ازاي احجز", "ازاي اعمل حجز", "خطوات الحجز", "طريقه الحجز", "اقطع تذكره", "اشتري تذكره", "احجز رحله", "اخطط رحله", "how to book", "how do i book", "booking steps", "buy a ticket", "how to buy", "plan a trip", "how does booking work"]],
        `خطوات الحجز من "Plan a Trip":\n1. اكتب من فين ولفين (أو دوس 📍 لموقعك، أو اختار من الخريطة)\n2. اختار الوقت (دلوقتي أو ميعاد تاني) والأولوية: الأسرع أو الأرخص أو أقل تحويلات\n3. دوس Find routes واختار الطريق اللي يعجبك\n4. ادفع من المحفظة أو كارت أو محفظة موبايل\n5. هتلاقي QR واحد للرحلة كلها في My Tickets، بيفتح قبل أول ميعاد بنص ساعة، وبتمسحه على بوابة الدخول في أول محطة وبوابة الخروج في آخر محطة بس (من غير سكان لما تغيّر الخط).\nأو أسهل: قولي هنا "عاوز اروح ..." وأنا أحجزلك.`,
        `Booking from "Plan a Trip":\n1. Enter From and To (or tap 📍, or pick on the map)\n2. Choose the time and a priority: fastest, cheapest or fewest transfers\n3. Tap Find routes and pick one\n4. Pay with the wallet, a card or a mobile wallet\n5. Your single QR for the whole trip is in My Tickets; it opens 30 minutes before departure. Scan it at the entry gate of your first station and the exit gate of your final station (no scan when you change lines).\nOr just tell me here: "I want to go to ...".`),
    T("topup", [["اشحن", "شحن", "اشحن المحفظه", "شحن المحفظه", "اضيف فلوس", "احط فلوس", "ازود الرصيد", "top up", "topup", "add money", "recharge", "charge my wallet"]],
        `شحن المحفظة من صفحة Wallet & Payments:\n• اختار مبلغ (50 / 100 / 200 / 500) أو اكتب أي مبلغ من ${TOPUP_MIN_AMOUNT} لـ ${TOPUP_MAX_AMOUNT} جنيه\n• ادفع بطريقة محفوظة، أو كارت جديد (فيزا/ماستركارد/ميزة)، أو محفظة موبايل (فودافون كاش، أورانج كاش، e& money، WE Pay، InstaPay)\n• دوس Top up.\nفلوس الحجوزات الملغية بترجع المحفظة على طول.`,
        `Top up on the Wallet & Payments page:\n• Pick 50/100/200/500 or any amount from ${TOPUP_MIN_AMOUNT} to ${TOPUP_MAX_AMOUNT} EGP\n• Pay with a saved method, a new card (Visa/Mastercard/Meeza) or a mobile wallet (Vodafone Cash, Orange Cash, e& money, WE Pay, InstaPay)\n• Tap Top up.\nRefunds from cancelled trips come back to the wallet instantly.`),
    T("rewards", [["نقاط", "النقاط", "نقطه", "بوينت", "بوينتس", "مكافات", "مكافآت", "points", "rewards", "loyalty"]],
        `النقاط: كل تذكرة = ${LOYALTY_POINTS_PER_TICKET} نقط، وكل ${LOYALTY_REDEEM_POINTS} نقطة بتتحول ${REWARD_EGP} جنيه في محفظتك لوحدها. تقدر تشوف نقاطك في صفحة المحفظة، أو اسألني "نقاطي كام؟".`,
        `Reward points: every ticket = ${LOYALTY_POINTS_PER_TICKET} points, and every ${LOYALTY_REDEEM_POINTS} points become EGP ${REWARD_EGP} in your wallet automatically. See them on the Wallet page.`),
    T("notifications", [["اشعارات", "الاشعارات", "اشعار", "تنبيهات", "notifications", "notification", "alerts"]],
        `الإشعارات في الجرس اللي فوق: بيوصلك إشعار بكل حجز ودفع وإلغاء.`,
        `Notifications are under the bell at the top: you get one for every booking, payment and cancellation.`),
    T("download", [["انزل التطبيق", "تحميل التطبيق", "حمل التطبيق", "انزل الابلكيشن", "تحميل الابلكيشن", "انزل البرنامج", "download", "apk", "اندرويد", "android", "ايفون", "iphone", "ios", "play store", "بلاي ستور", "اب ستور", "app store"]],
        `تطبيق الأندرويد: ادخل ${SITE}/download.html ودوس "Download for Android" (ملف ARRIVE.apk، أندرويد 7 أو أحدث). لو الموبايل سأل، فعّل "Allow from this source" وبعدين Install.\nعلى الآيفون استخدم الموقع من Safari، فيه كل حاجة التطبيق فيه.`,
        `Android app: open ${SITE}/download.html and tap "Download for Android" (ARRIVE.apk, Android 7+). If asked, allow installing from this source, then Install.\nOn iPhone use the website in Safari; it has everything the app has.`),
    T("privacy", [["امان", "الامان", "امن", "خصوصيه", "الخصوصيه", "تشفير", "بياناتي في امان", "privacy", "secure", "security", "safe", "is my data"]],
        `بياناتك في أمان: الرقم القومي متشفّر ومبيظهرش منه غير آخر 4 أرقام، والكارت بيتحول لتوكن آمن في المتصفح والسيرفر بيحفظ نوعه وآخر 4 أرقام بس، عمره ما بيشوف الرقم كامل ولا الـ CVV.`,
        `Your data is protected: the national ID is encrypted and only its last 4 digits are shown; cards become a secure token in your browser and ARRIVE keeps only the card type and last 4 digits, never the full number or CVV.`),
    T("cancel_rules", [["الغي ازاي", "ازاي الغي", "الالغاء ازاي", "سياسه الالغاء", "ينفع الغي", "اقدر الغي", "how to cancel", "cancellation policy", "can i cancel"]],
        `تقدر تلغي الحجز في أي وقت طالما ما دخلتش من البوابة، من My Tickets أو قولي هنا "الغي الحجز". لو كان مدفوع الفلوس بترجع محفظتك على طول والـ QR بيبطل في نفس اللحظة. والحجز اللي مش مدفوع بيتلغي لوحده بعد ${BOOKING_HOLD_MINUTES} دقيقة.`,
        `You can cancel at any time as long as you have not entered the gate, from My Tickets or by telling me "cancel my booking". Paid money returns to your wallet instantly and the QR stops working at once. Unpaid bookings expire after ${BOOKING_HOLD_MINUTES} minutes.`)
];

// the best topic for a message, or null (more matched groups / longer phrases win)
export const helpTopic = (text) => {
    // ؟ ، ؛ are in the Arabic block, so normalize() keeps them glued to the word before
    const t = ` ${normalize(String(text ?? "").replace(/[؟،؛«»]/g, " "))} `;
    // Arabic words may carry و / ب / ل / ف / ك and ال or لل in front: "للايفون" = "ايفون"
    const has = (w) => t.includes(w) || (/^ [؀-ۿ]/.test(w) && new RegExp(` [وبلفك]?(ال|لل)?${w.trim().replace(/^ال/, "")} `).test(t));
    let best = null;
    for (const topic of HELP_TOPICS) {
        const hits = topic.groups.map((g) => g.filter(has));
        if (hits.some((h) => !h.length)) continue;
        const score = hits.reduce((n, h) => n + Math.max(...h.map((w) => w.length)), 0);
        if (!best || score > best.score) best = { topic, score };
    }
    return best?.topic ?? null;
};
