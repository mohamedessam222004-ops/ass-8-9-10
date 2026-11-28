# المميزات الجديدة: الـ API

كل المسارات محتاجة `Authorization: Bearer <access_token>`، ما عدا مسارات `/scanner`، ودي محتاجة `x-scanner-key`.
الرد دايماً جوه `data`.

## 1. المساعد (Chatbot)

المستخدم بيكتب جملة عادية، والمساعد بيفهم منها:
- **الأماكن:** بالعربي أو الإنجليزي، وبيصلّح الأخطاء البسيطة زي "العتبا". بيفهم كمان الأماكن المفضلة ("من البيت") وموقع الموبايل.
- **الوقت:** زي "بكرة الساعة 8 الصبح" أو "بعد ساعة".
- **التفضيلات:** "أرخص"، "أسرع"، "من غير تحويل"، "بالمترو".

بعدها بيجيب ترشيحات الـ AI. المستخدم بيختار واحد، والمساعد بيحجز كل مقاطع الرحلة مرة واحدة ويدفع ويرجّع QR واحد للرحلة كلها.

```
POST /chat/message
{ "text": "عاوز اروح العتبة", "conversationId": "<اختياري>", "location": { "lat": 30.04, "lng": 31.23 } }
```

- **أول رسالة من غير `conversationId`** بتفتح محادثة جديدة، والرد بيرجع فيه `conversationId`. ابعته مع كل رسالة بعد كده.
- **ابعت `location`** لما المستخدم يشارك موقعه. المساعد بيفتكره 30 دقيقة.
- **شكل الرد:**
  ```
  { conversationId, reply: { text, intent, data, suggestions } }
  ```
  - `text`: الرد اللي يتعرض للمستخدم.
  - `intent`: نوع الرد، والواجهة ترسم على أساسه.
  - `suggestions`: أزرار رد سريع.

| `intent` | معناه | فيه `data` إيه |
|---|---|---|
| `ask_origin` / `ask_destination` | المساعد محتاج يعرف البداية أو الوجهة | |
| `trip_options` | الترشيحات | `options[]`: لكل ترشيح `option, totalPrice, totalMinutes, transfers, labels, legs, departureTime, explanation` |
| `booking_created` | الحجز اتعمل ومستني الدفع | `booking { id, totalCost, expiresAt }`, `balance` |
| `ticket` | اتدفع، وده الـ QR | `pass.qr.payload`, `pass.qr.imageDataUrl`, `pass.legs` |
| `payment_failed` / `payment_method_needed` | الدفع ما نجحش | `reason` |
| `confirm_cancel` → `cancelled` | الإلغاء بعد التأكيد | `bookingId` |
| `balance` / `bookings` / `faq_*` / `greeting` / `unknown` | ردود عادية | |

مثال لمحادثة كاملة:
```
user: عاوز اروح العتبة           → ask_origin
user: من حلوان                   → trip_options (3 اقتراحات)
user: احجز 1                     → booking_created
user: ادفع من المحفظة            → ticket (QR)
```
وممكن الاختيار والدفع في رسالة واحدة: `"احجز التاني وادفع من المحفظة"`.

**الأزرار:** ممكن تبعت `action` بدل `text`:
```
{ "conversationId": "...", "action": { "type": "choose", "option": 2, "pay": "wallet" } }
```
أنواع الـ action: `choose` (option, pay?)، `pay` (source: wallet|method)، `plan` (from, to, departAt?, preferences?)، `cancel` (confirm?)، `ticket`، `bookings`، `balance`.

**مسارات تانية للمحادثات:**
- `GET /chat/conversations`
- `GET /chat/conversations/:id` (المحادثة برسايلها)
- `PATCH /chat/conversations/:id/close`
- `POST /chat/conversations/:id/feedback` بـ `{ rating 1-5, comment?, messageId? }`

لو خدمة الـ AI واقفة، المساعد بيكمّل بالمخطط الداخلي بتاع `/journey/search`.

## 2. الأماكن المفضلة

- `GET /user/favorites`
- `POST /user/favorites` بـ `{ label, stationId }` أو `{ label, lat, lng }`، وتقدر تضيف `name`
- `PATCH /user/favorites/:id`
- `DELETE /user/favorites/:id`

أقصى عدد 20 مكان. الـ `label` ماينفعش يتكرر لنفس المستخدم.

## 3. تقييم الرحلة

- `POST /booking/:id/review` بـ `{ rating 1-5, comment? }`. مسموح بس لما الحجز يبقى `completed`، أو بعد ميعاد الوصول. تقييم واحد لكل حجز.
- `GET /booking/:id/review` بيرجّع `{ review, canReview }`.
- `GET /booking/reviews/mine`

## 4. الأدمن (`/admin`، للـ role = 1 بس)

**التقارير:** كلها بتاخد `?from=YYYY-MM-DD&to=YYYY-MM-DD`، والافتراضي آخر 30 يوم.

| المسار | بيرجّع إيه |
|---|---|
| `GET /admin/reports/overview` | المستخدمين، الحجوزات بالحالة، نسبة التحويل والإلغاء، الإيراد (إجمالي / استرداد / صافي)، التذاكر، المسح، التقييمات، علامات التلاعب |
| `GET /admin/reports/daily` | سلسلة يومية للرسوم البيانية |
| `GET /admin/reports/routes` | الخطوط الأكثر استخداماً بالإيراد والتقييم، وتوزيع حسب نوع المواصلة |
| `GET /admin/reports/stations` | أكتر محطات ركوب ونزول، والركوب على ساعات اليوم |
| `GET /admin/reports/scans` | المسح بالنتيجة والسبب |
| `GET /admin/reports/chatbot` | استخدام المساعد، الرسايل اللي ما فهمهاش، والتقييم |
| `GET /admin/reviews?minRating=&maxRating=` | التقييمات مع ملخص |

**كشف التلاعب:** فيه job بيشتغل كل 5 دقايق.

| المسار | بيعمل إيه |
|---|---|
| `GET /admin/fraud/rules` | القواعد وحدودها |
| `GET /admin/fraud/flags?status=open&severity=high` | العلامات |
| `POST /admin/fraud/scan` | يشغّل الكشف دلوقتي |
| `PATCH /admin/fraud/flags/:id` | بـ `{ status: reviewed\|dismissed\|actioned, note?, deactivateUser? }` |
| `GET /admin/fraud/users/:id` | درجة المخاطرة لمستخدم |

القواعد:
- `repeated_payment_failures`: محاولات دفع فاشلة كتير.
- `card_testing`: كروت جديدة كتير.
- `rapid_topups` و `large_topups`: شحن محفظة كتير أو بمبالغ كبيرة.
- `booking_churn`: إلغاءات كتير.
- `qr_reuse`: QR اتمسح تاني بعد ما اتستخدم.
- `offline_conflict`: QR اتقبل أوفلاين وطلع مستخدم في مكان تاني.

النظام مابيوقفش حساب لوحده. الأدمن هو اللي بيقرر.

**أجهزة المسح:**
- `GET /admin/scanners`
- `POST /admin/scanners` بـ `{ name, stationId?, gate: entry|exit|both }`. بيرجّع `apiKey` مرة واحدة بس.
- `PATCH /admin/scanners/:id`
- `POST /admin/scanners/:id/rotate-key`

## 5. أجهزة المسح والتحقق أوفلاين (`/scanner`، بـ `x-scanner-key`)

| المسار | بيعمل إيه |
|---|---|
| `GET /scanner/public-key` | المفتاح العام (Ed25519) للتحقق من الـ bundle. مش محتاج مفتاح الجهاز |
| `POST /scanner/scan` | مسح أونلاين بـ `{ payload, gate? }`، تذكرة عادية أو QR الرحلة |
| `GET /scanner/offline-bundle` | `{ content, signature }`: قايمة موقّعة بالـ QR الصالحة لـ 24 ساعة (sha256 بس، مش الـ QR نفسه) |
| `POST /scanner/sync` | رفع المسحات بعد رجوع النت |

شكل طلب الـ sync:
```
{ "scans": [ { "id": "<uuid من الجهاز>", "payload", "gate", "scannedAt", "offlineResult": "accepted" } ] }
```

خطوات الجهاز وهو أوفلاين:
1. يتحقق من `signature` على `content` بالمفتاح العام.
2. يعمل `sha256` للـ QR الممسوح ويدوّر عليه في `entries`.
3. يتأكد إن الوقت الحالي بين `validFrom` و `validUntil`.
4. يسجّل المسحة عنده محلياً.
5. أول ما النت يرجع، يرفع كل المسحات بـ `/scanner/sync`.

نفس الـ `id` لو اتبعت مرتين مابيتنفذش تاني.
