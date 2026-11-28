# QR Layer

كل تذكرة مدفوعة ليها QR موقّع. الراكب بيعرضه، والأدمن/المشغّل بيمسحه عند الدخول، والتذكرة بتتستهلك مرة واحدة.

## الفكرة
- الـ QR فيه نص واحد: `ITS1.<ticketId>.<nonce>.<signature>`.
- `signature` = HMAC-SHA256 على `ticketId.nonce` بمفتاح سري مشتق من `ENC_KEY`. محدش يقدر يألّف QR، ومفيش بيانات شخصية جواه.
- الـ QR بيتعمل لما الراكب يطلبه أول مرة (جدول `qr_codes`، صف لكل تذكرة). مفيش تغيير على جدول `tickets` الموجود.
- الدخول والخروج بيحصلوا جوه transaction مع قفل صف التذكرة (`FOR UPDATE`): لو 5 scanners مسحوا نفس التذكرة في نفس اللحظة، واحد بس بينجح.
- كل محاولة مسح (ناجحة أو مرفوضة) بتتسجل في `qr_scan_logs`.

## الـ Endpoints (كلها محتاجة Bearer token)
| Method | Path | مين | الوصف |
|---|---|---|---|
| GET | `/ticket` | راكب | تذاكري. `?status=issued\|used\|cancelled` `?page=` `?limit=` |
| GET | `/ticket/:id` | راكب/أدمن | تفاصيل تذكرة (الراكب يشوف بتاعته بس، غيرها 404) |
| GET | `/ticket/:id/qr` | راكب/أدمن | JSON فيه `payload` + `image` (PNG base64) |
| GET | `/ticket/:id/qr?format=png` | راكب/أدمن | الصورة نفسها `image/png` |
| POST | `/ticket/scan` | أدمن | مسح QR |
| GET | `/ticket/scans` | أدمن | سجل المسح. `?result=accepted\|rejected` `?ticketId=` |

### `POST /ticket/scan`
```json
{ "gate": "entry", "payload": "ITS1....", "consume": true, "tripId": "<اختياري>" }
```
- `gate` إجباري: `"entry"` (بوابة الدخول) أو `"exit"` (بوابة الخروج). نفس الشغل لكل وسائل النقل.
- `consume: false` = تحقق بس من غير ما الحالة تتغير (معاينة).
- `tripId` (اختياري): لو الـ scanner عارف الرحلة اللي واقف عليها، التذكرة لازم تبقى لنفس الرحلة.

الرد الناجح: `{ valid, gate, consumed, rideMinutes, ticket: { ticketNumber, status, seatNumber, trip, route, enteredAt, exitedAt, validFrom, validUntil } }`

## دورة حياة التذكرة
```
issued --(مسح دخول)--> entered --(مسح خروج خلال أقصى مدة)--> used   (مقفولة نهائياً)
                          |
                          +--(خروج بعد أقصى مدة)--> expired            (مقفولة)
issued/entered --(إلغاء الحجز)--> cancelled
```
- **الدخول:** التذكرة لازم تبقى `issued` وجوه نافذة الصلاحية (من `TICKET_CHECKIN_EARLY_MINUTES` = 60 دقيقة قبل ميعاد الرحلة لحد `TICKET_CHECKIN_LATE_MINUTES` = 180 دقيقة بعده). بعد المسح بتبقى `entered` ووقت الدخول بيتسجل.
- **بين الدخول والخروج:** التذكرة `entered` والـ QR بتاعها لسه شغال (محتاجاه للخروج). أقصى مدة `TICKET_MAX_RIDE_MINUTES` = 240 دقيقة (4 ساعات).
- **الخروج:** لازم تبقى `entered`. لو خلال أقصى مدة بتبقى `used` وبيتسجل وقت الخروج و`rideMinutes`. لو المدة عدّت بتتحول `expired` والمسح بيترفض.
- **بعد الخروج:** التذكرة `used` ومينفعش تتستخدم تاني، لا دخول ولا خروج، ومالهاش QR.

## حالات الرفض
| الحالة | الكود | reason في السجل |
|---|---|---|
| QR مش بالشكل الصح / توقيع غلط / nonce قديم | 400 | `invalid_qr` |
| التذكرة مش موجودة | 404 | `ticket_not_found` |
| `gate` ناقص أو غلط | 400 | - |
| دخول لتذكرة داخلة بالفعل | 409 | `already_entered` |
| خروج لتذكرة ماتمسحتش دخول | 409 | `not_entered` |
| التذكرة خلصت (دخول وخروج اتعملوا) | 409 | `already_used` |
| الخروج بعد أقصى مدة، أو تذكرة expired | 409 | `ride_too_long` |
| التذكرة/الحجز ملغي أو مش مؤكد | 409 | `not_valid` |
| الرحلة اتلغت | 409 | `trip_cancelled` |
| تذكرة لرحلة تانية | 409 | `wrong_trip` |
| بدري (قبل فتح الصعود) | 409 | `too_early` |
| متأخر (النافذة خلصت) | 409 | `expired` |

## نافذة الصلاحية
من `TICKET_CHECKIN_EARLY_MINUTES` (افتراضي 60) قبل ميعاد الرحلة لحد `TICKET_CHECKIN_LATE_MINUTES` (افتراضي 180) بعده. الرحلات مفيهاش وقت وصول مخزّن عشان كده النافذة بعد الميعاد ثابتة.

## ملاحظات
- المسح للأدمن بس (مفيش role "مشغّل" منفصل لسه). لو عايز role للمشغّلين ضيفه في `RoleEnum` وغيّر الـ authorization في `ticket.controller.js`.
- التذكرة الملغية أو المستخدمة مالهاش QR (الطلب بيرجع 409).
- جدول `qr_codes` بيتعدّل تلقائي عند تشغيل السيرفر (بيضيف عمودي `enteredAt` و`enteredBy` لو ناقصين).
- الـ QR مش بيتجدد تلقائي. لو عايز تبطّل QR قديم (مثلاً الراكب بيشتكي إنه اتسرّب) غيّر الـ `nonce` في صف `qr_codes`.

## الاختبار
```
npm run test:qr      # محتاج السيرفر شغال + db_uri بنفس الداتابيز
```
بيغطي: صلاحيات، تزوير، نافذة الوقت، الدخول والخروج، منع الاستخدام بعد الخروج، أقصى مدة للرحلة، 5 مسحات متزامنة (دخول وخروج)، تذكرة ملغية، سجل المسح. وفي الـ Postman: Booking > Ticket QR و Scan QR (entry / exit)، و Admin > Scan QR.
