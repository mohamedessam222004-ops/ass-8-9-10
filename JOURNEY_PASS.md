# حجز الرحلات بالمحطات + QR واحد للرحلة كلها

## ⚠️ الأول: لو بتشتغل على `final.backup` (its_rebuild)
اتأكدت إن الباك-إند **مكانش هيشتغل** عليها كما هي، لأن زميلك سايب جداول فاضية بنفس أسامي جداولنا بس بأعمدة مختلفة
(users, passengers, bookings, booking_segments, tickets, payments, payment_methods, wallets, invoices, ... )،
و Sequelize مبيعدّلش جدول موجود، فكان بيطلع `column "firstName" does not exist`. كمان `vehicles` و`trips` فاضيين، وده مش مشكلة: التذكرة مش مربوطة برحلة ثابتة (شوف تحت).
الخطوات بالترتيب:
1. Restore لـ `final.backup` في قاعدة its_rebuild.
2. `psql -d its_rebuild -f scripts/prepare-final-db.sql` ← بينقل جداول زميلك الفاضية لسكيما `legacy` (من غير مسح، وبيرفض لو فيها داتا).
3. شغّل الباك-إند مرة (بيعمل جداولنا).
4. استبدل `src/db/model/vehicle.model.js` (جدول vehicles عندك أعمدته `plate_number` و`transport_type`).

اللي اتحسّن عشان الداتا الجديدة: ربط المقطع بالـ route الحقيقي من `route_stations` (عن طريق `transit_station_catalog.station_id`) بدل الاسم،
والأجرة من `fare_rules` (حسب عدد المحطات للمترو/المونوريل/LRT/BRT، وأرخص درجة للقطارات)، والـ HSR أجرة تجريبية 100 لأن مفيش fare_rules ليه.

## الفكرة
العميل مش بيدخل trip id. بيكتب **من فين** و**لفين** (اسم محطة عربي/إنجليزي، رقم محطة، أو موقعه lat/lng).
السيستم بيبني الشبكة من جدول `transit_station_catalog` (كل الخطوط: metro / monorail / lrt / brt / hsr / enr)،
ويدوّر على كل المسارات (مباشر + بتحويل لحد 3 تحويلات)، ويرجّع الاختيارات: **cheapest / fastest / fewest_transfers**
+ بدائل، كل اختيار فيه كل مواصلة (محطة الركوب والنزول، الميعاد، السعر، المقاعد) والسعر الكلي.
العميل يختار اختيار → `book` بيحجز **كل المواصلات مرة واحدة** (حجز واحد) → بعد الدفع بيتصدر **QR واحد** للرحلة كلها.

## قاعدة الـ QR (الافتراض اللي اتعمل عليه)
- QR واحد لكل حجز، وهو **لينك**: `<PUBLIC_WEB_URL>/trip.html#ITS3.<token>`
  - أي موبايل يعمل اسكان بيفتح صفحة فيها تفاصيل الرحلة (المحطات، المواعيد، المقعد، الحالة: صالحة / اتلغت / خلصت) من غير تسجيل دخول.
    الصفحة بتبعت التوكن لـ `POST /journey/pass/view` والرد فيه تفاصيل الرحلة بس (مفيش passId ولا bookingId ولا بيانات الراكب).
  - `<token>` = AES-256-GCM لـ (passId + nonce)، بمفتاح على السيرفر بس (`GATE_QR_KEY`، أو مشتق من `ENC_KEY`). الموبايل بيشوف حروف ملخبطة؛
    اللي بيستخدمه فعلاً هو جهاز البوابة (المايكروكنترولر): بيبعت النص الممسوح كله (أو من `ITS3.` لآخره) لـ `POST /scanner/scan`
    والرد `{ open: true, ... }` = افتح البوابة. أي رفض = HTTP 4xx ومعاه `reason`.
  - الـ QR القديم `ITS2.<passId>.<nonce>.<signature>` لسه مقبول على البوابات.
  - أوفلاين: `qrHash` في الـ bundle = sha256 للنص من `ITS3.` لآخره (و`legacyQrHash` للقديم). والجهاز يسأل `GET /scanner/revoked?since=` كل دقيقة عشان يرفض الحجوزات اللي اتلغت فوراً.
- بيتقبل من **60 دقيقة قبل أول مواصلة** لحد **آخر وصول + ساعتين** (`JOURNEY_PASS_EARLY_MINUTES` / `JOURNEY_PASS_EXTRA_MINUTES`).
- لو العميل **دخل** (مسح دخول أول مواصلة) وعدّت الساعتين → **بيكمل شغال** لحد ما يسجّل خروج من آخر مواصلة.
- لو **عمره ما دخل** وعدّت المدة → `expired`.
- كل مواصلة ليها دخول وخروج بالترتيب (دخول مواصلة 2 بعد خروج مواصلة 1). خروج آخر مواصلة → الرحلة `completed` والحجز `completed`، والـ QR مبقاش ينفع.
- لو الحجز اتلغى (`PATCH /booking/:id/cancel`) → في نفس الطلب: الحجز يتلغي، الـ QR يبطل (`journey_passes.status = cancelled`)، والفلوس ترجع المحفظة،
  والرد فيه `refund: { refunded, amount, currency, to: "wallet", walletBalance, refundedAt, qrRevoked }`. لو أي خطوة فشلت مفيش حاجة منهم بتحصل.
- (لو عايز قاعدة مختلفة قولّي، التعديل في `pass.service.js` بس.)

## الملفات الجديدة (انسخها زي ما هي)
- `src/db/model/journeyPass.model.js`  ← 4 جداول جديدة: booking_segment_stops, journey_passes, journey_pass_legs, journey_pass_scans (بتتعمل لوحدها بـ sync، مفيش تعديل على جداولك)
- `src/modules/journey/` ← network.js, planner.js, journey.service.js, pass.crypto.js, pass.service.js, journey.controller.js, index.js
- `src/db/model/vehicle.model.js` ← بيطابق أعمدة جدول vehicles الحقيقي
- `scripts/prepare-final-db.sql` (الخطوات فوق)
- `src/db/model/qrCode.model.js` ← جدول الـ QR القديم اتسمّى `ticket_qr_codes` / `ticket_qr_scan_logs` (عشان مايتعارضش مع جدول `qr_codes` بتاع زميلك)
- `scripts/journey-pass-test.mjs` ← اختبار (68 check)
- `postman/journey-pass.postman_collection.json` ← Import في Postman

## التعديلات في ملفاتك (5 أماكن صغيرة)
1. `src/db/model/index.js` — ضيف قبل آخر سطر:
   `export *from './journeyPass.model.js'`
2. `src/modules/index.js` — ضيف:
   `export *from "./journey/index.js"`
3. `src/main.js` — ضيف `journeycontroller` في import بتاع `./modules/index.js`، وضيف تحت `app.use("/ticket", ...)`:
   `app.use("/journey",journeycontroller)`
4. `src/modules/config.js` — ضيف في الآخر:
```js
export const JOURNEY_PASS_EARLY_MINUTES = parseInt(process.env.JOURNEY_PASS_EARLY_MINUTES ?? "60")
export const JOURNEY_PASS_EXTRA_MINUTES = parseInt(process.env.JOURNEY_PASS_EXTRA_MINUTES ?? "120")
export const JOURNEY_WALK_SPEED_M_MIN = parseInt(process.env.JOURNEY_WALK_SPEED_M_MIN ?? "70")
export const JOURNEY_NEAR_STATION_METERS = parseInt(process.env.JOURNEY_NEAR_STATION_METERS ?? "2500")
```
5. `src/modules/booking/booking.service.js` — 4 تعديلات:
   - غيّر تعريف الدالة إلى `export const createBooking = async (user, body = {}, options = {}) => {`
   - غيّر `price: fareOf(trip.routeId),` إلى `price: options.fares?.[index] ?? fareOf(trip.routeId),`
   - غيّر `total += fareOf(trip.routeId);` إلى `total += options.fares?.[index] ?? fareOf(trip.routeId);`
     (الأسعار بتتبعت من السيرفر فقط، مش من body العميل)
   - فوق مع الـ imports: `import { issueJourneyPassInTransaction } from "../journey/pass.service.js";`
   - جوه `confirmBookingInTransaction` قبل السطر `booking.status = BookingStatusEnum.CONFIRMED;` ضيف:
     `await issueJourneyPassInTransaction({ bookingId, segments, transaction });`

الحجز القديم بـ tripId مبيتأثرش (مفيهوش pass).

## الـ API
| Method | Path | مين | وظيفتها |
|---|---|---|---|
| GET | `/journey/places?q=` | راكب | autocomplete للمحطات (عربي/إنجليزي) |
| POST | `/journey/search` | راكب | `{from, to, departAt?, maxTransfers?, modes?}` → الاختيارات |
| POST | `/journey/book` | راكب | `{proposalToken, payment?}` → حجز كل المواصلات (وبيدفع لو بعت payment) |
| GET | `/journey/pass/booking/:bookingId` | راكب | الـ QR (payload + صورة) وحالة كل مواصلة. `?format=png` للصورة |
| GET | `/journey/pass` | راكب | كل الـ passes بتاعتي |
| POST | `/journey/pass/scan` | أدمن | `{payload, gate:"entry"/"exit", stationId?}` |
| GET | `/journey/pass/scans` | أدمن | سجل المسح |

`from` / `to` ممكن: `"Attaba"` أو `"العتبة"` أو `30` (رقم محطة) أو `{"lat":30.01,"lng":31.2}`.
`modes` اختياري: `["metro","brt"]` لتحديد وسائل معينة.

## افتراضات لازم تعرفها
- **الأجرة**: `fare_rules` (عدد المحطات) ثم `base_fare` ثم أجرة تجريبية. الحجز القديم بـ tripId لسه بيحسب بالطريقة القديمة.
- **ربط المقطع بـ route**: من `route_stations` (محطة الركوب والنزول لازم الاتنين في الـ route)، ولو مفيش ربط بيرجع للاسم.
- **توقيت الرحلة**: جدول `trips` مفيهوش اتجاه ولا أوقات الوقوف، فبفترض إن `start_time` = بداية الخط وبحسب وقت الوصول لكل محطة بالمسافة والسرعة. لو مفيش رحلة متاحة لمواصلة، الاختيار بيظهر `bookable:false` ومفيهوش proposalToken.
- **التحويل بين الخطوط**: نفس اسم المحطة أو أقل من 300 م (`TRANSFER_WALK_METERS`) + `TRANSFER_BUFFER_MINUTES`.
- بتتعرض بس المحطات `operating`. أقصى 4 مواصلات في الحجز (حد حجزك الحالي).
- **مفيش رحلات ثابتة ومفيش تحقق من جدول رحلات**: المواصلات شغالة طول اليوم، فالعميل بيحجز ويدفع تذكرة من محطة لمحطة. وقت الركوب تقدير (انتظار بسيط + زمن الركوب + مهلة التحويل). جدول الحجز محتاج `trip`، فالنظام بيعمل لكل مقطع سجل trip تلقائي وقت الحجز على مركبة نظام اسمها `SVC-<النوع>` (سعتها كبيرة). مش محتاج تولّد حاجة.

## لو مشغّل الـ QR لسه بيستخدم `/ticket/scan` القديم
الـ QR القديم لكل تذكرة لسه موجود، لكن `ticket.service.js` مكتوب على `trip.departureTime` و trip id من نوع uuid، ودول مختلفين عن جدول `trips` بتاعك (`start_time` + id رقم). للرحلات المركبة استخدم `/journey/pass/*` بس.
