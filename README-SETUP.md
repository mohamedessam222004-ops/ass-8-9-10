# تشغيل المشروع على الداتا بيز (PowerShell)

الداتا بيز النهائية موجودة في المشروع: `database/final.backup`
(pg_dump custom format من PostgreSQL 18، اسم الداتا بيز الأصلي its_rebuild).

1) اعمل داتا بيز جديدة واعمل فيها restore للباك أب:
   & "C:\Program Files\PostgreSQL\18\bin\createdb.exe" -U postgres its_final
   & "C:\Program Files\PostgreSQL\18\bin\pg_restore.exe" -U postgres -d its_final --no-owner --no-privileges database\final.backup

2) جهّزها للباك-إند (مرة واحدة بس، قبل أول تشغيل للسيرفر):
   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -d its_final -f scripts\prepare-final-db.sql
   ده بينقل جداول زميلك الفاضية اللي أساميها زي جداول الباك-إند (users, bookings, payments, ...) لسكيما legacy
   من غير ما يمسح حاجة. بيرفض لو أي جدول منهم فيه داتا.

3) في .env.development (انسخه من .env.example) خلّي الاتصال على its_final:
   db_uri=postgresql://postgres:PASSWORD@localhost:5432/its_final

4) npm install   ثم   npm run start:dev
   المفروض يظهر: DB connected succesful  وبعدها  Example app listening on port 3000
   (السيرفر بيعمل الجداول الناقصة لوحده)

5) جرّب من Postman:
   POST /auth/signup  ثم  POST /auth/login  (خد الـ access_token)
   GET  /booking/stations           (خد id محطتين على نفس الخط)
   GET  /booking/trips?from=ID&to=ID
   POST /booking                    body: { "segments": [ { "tripId": "..." } ] }

اختبار شامل (السيرفر شغال في terminal تاني):
   node scripts/smoke-test.mjs

## خدمة الـ AI لترشيح المسارات (ai-service/)
خدمة Python (FastAPI) جوه المشروع، والباك اند بيكلمها عن طريق `AI_SERVICE_URL` (افتراضي `http://localhost:8000`).

```bash
cd ai-service
py -3.13 -m venv venv
venv\Scripts\python -m pip install -r requirements.txt -r requirements-dev.txt
npm run ai:start     # من جذر المشروع: يشغّل الخدمة على 8000
npm run ai:test      # 16 اختبار
```

### الـ endpoints في الباك اند (محتاجة توكن)
- `POST /journey/recommend`: نفس body بتاع `/journey/search` (`from`, `to`, `departAt`, `maxTransfers`) + `preferences` اختياري:
  `{ "time_weight": 0.2, "cost_weight": 0.7, "transfer_weight": 0.1, "preferred_modes": ["metro"], "avoided_modes": ["hsr"] }`.
  كل option راجعة بنفس شكل `/journey/search` + `ai` (rank, score, badges, explanation عربي/إنجليزي، والمقاطع كاملة بالـ path للخريطة).
  الـ options القابلة للحجز فيها `proposalToken` يتحجز بـ `POST /journey/book` زي العادي.
  السعر (`totalPrice`) محسوب بقواعد الأجرة بتاعة الحجز، مش أسعار الـ AI التجريبية.
- `GET /journey/recommend/health`: حالة خدمة الـ AI.

لو الخدمة واقفة: `503` ومعاه `fallback: "POST /journey/search"`.
مسارات الـ AI اللي بتعدي على محطات مش موجودة في `transit_station_catalog` أو مش `operating` بترجع `bookable: false` مع `note` بالسبب.

### المحطات اللي لسه متفتحتش (pending / under_construction)
شغالة في السيستم كأنها مفتوحة (بحث + ترشيح AI + حجز)، عن طريق `JOURNEY_BOOKABLE_STATUSES` (الافتراضي `operating,under_construction,pending`).
كل مقطع بيعدّي على محطة مش مفتوحة فعلاً عليه `notYetOpened: true` (وعلى الـ option كلها)، و`from.status` / `to.status` فيهم الحالة الحقيقية، عشان الواجهة تعلّم عليها.
لما تتفتح فعلاً وتتغير حالتها لـ `operating` مفيش حاجة تتغير. ولو عايز تقفلها: `JOURNEY_BOOKABLE_STATUSES=operating`.

### تصليح كتالوج Metro Line 3 (Kit Kat)
الفرعين `rod_el_farag` و`cairo_university` مكانش فيهم محطة التفرّع Kit Kat، فمكانش ممكن تركب الفرع منها.
[scripts/fix-line3-kitkat.sql](scripts/fix-line3-kitkat.sql) بيضيف Kit Kat كـ seq 23 في أول كل فرع (بنفس `station_id` 304).
آمن لو اتشغّل أكتر من مرة. **لازم يتشغّل على أي داتا بيز تانية (production مثلاً):** `psql "$db_uri" -f scripts/fix-line3-kitkat.sql`
