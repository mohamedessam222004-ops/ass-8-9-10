# خدمة الـ AI لترشيح المسارات متعددة الوسائط

خدمة Python (FastAPI) **منفصلة** عن مشروع Node. بتقرا شبكة المواصلات من داتا بيز عبدالرحمن
(`network_nodes` و`network_edges` و`routes` و`transit_station_catalog`) وبترجّع مسارات مرتّبة حسب تفضيلات المستخدم
مع شرح لسبب الترشيح (عربي وإنجليزي).

> المبدأ: الـ route engine بيحدد المسارات **الممكنة**، والترتيب بيحدد الأنسب **للمستخدم**. الأسعار ثابتة ومش متوقعة بالـ AI.

## التشغيل
```bash
pip install -r requirements.txt
mkdir data && cp /path/to/its_se.backup data/       # أو استخدم GRAPH_SOURCE=postgres + DATABASE_URL
uvicorn app.main:app --reload                       # http://localhost:8000/docs
pip install -r requirements-dev.txt && pytest -q    # 16 اختبار
```
متغيرات البيئة في `.env.example`. على Postgres الحي مش لازم PostGIS (الإحداثيات بتتحسب من `x1,y1,x2,y2`).

## الـ API
`POST /recommend`
```json
{
  "origin": {"name": "Helwan"},
  "destination": {"name": "Juhayna"},
  "departure_time": "2026-11-02T08:00:00",
  "preferences": {"time_weight": 0.2, "cost_weight": 0.7, "transfer_weight": 0.1,
                  "max_transfers": 3, "preferred_modes": ["metro"], "avoided_modes": ["hsr"]}
}
```
المكان ممكن يتحدد بـ `name` (عربي أو إنجليزي) أو `node_id` أو `catalog_id` (نفس id المحطة في تطبيق Node) أو `lat`+`lon`
(بيتحول لأقرب محطة من كل وسيلة: مشي لو أقل من 0.8 كم، وإلا مشوار تاكسي/ميكروباص تقديري). كل رحلة راجعة فيها `legs` (مع `route_id` و`from_catalog_id`/`to_catalog_id` عشان الحجز)،
و`total_minutes` و`fare_egp` و`transfers` و`score` و`badges` (recommended / fastest / cheapest / fewest_transfers / best_balanced)
و`explanation_en` / `explanation_ar`. وكمان `GET /stations?q=` و`GET /health`.

## إيه الحقيقي وإيه الافتراضي (مهم للتوثيق)
| الجزء | الحالة |
|---|---|
| الشبكة (253 محطة، 536 اتجاه، تحويلات بين الوسائل، وصلات باتجاه واحد) | حقيقي من الداتا بيز |
| الأسعار | **تجريبية** (نفس `FARE_BY_TYPE` في Node) لأن `base_fare` و`cost_egp` كلهم 0. أي route فيه `base_fare > 0` بيتستخدم تلقائياً |
| مشوار التاكسي/الميكروباص من وإلى المحطة | **تقديري بالكامل**: سرعة 30 كم/س، انتظار 5 دقايق، 15 جنيه + 6 جنيه/كم (كلها في `config.py`) |
| زمن الرحلة | **baseline** من `travel_time_seconds` + انتظار = نص الـ headway المفترض + زيادة 25% وقت الذروة للـ BRT بس. الافتراضات في `app/config.py` |
| الترتيب | معادلة `S(r)` من التصميم (cold-start). مفيش ML لسه |
| XGBoost / Learning-to-Rank | **مش متدرّب**: `trips` و`traffic_sensors` و`vehicle_telemetry` و`tickets` كلها فاضية في الباك أب |

`BaselinePredictor` ليه دالتين بس (`edge_seconds`, `wait_minutes`) — لما تتجمع بيانات فعلية استبدله بموديل متدرّب بنفس الشكل.

## حدود معروفة
- أي نقطة على الخريطة جوه مصر بتشتغل لو فيه محطة في حدود `MAX_ACCESS_KM` (40 كم). لو أبعد (زي سيوة) بيرجّع 422 برسالة واضحة. القيمة دي بدلت `MAX_SNAP_KM` القديمة.
- حدود مصر في الـ API مستطيل تقريبي (`EGYPT_LAT/LON`)، والواجهة بتستخدم polygon تقريبي، ومش حدود رسمية.
- الشبكة قطارات فقط (مفيش أتوبيس عادي في الداتا).
- كل خط مترو أو branch بيتحسب route مستقل، فتغيير خط المترو بيتحسب تحويل **وسعر جديد** (زي حجز Node حالياً).
- `catalog_id` بيتطابق بالاسم مع `transit_station_catalog` (247 من 253 محطة)، والباقي `null`.
- التنبؤ بيتحسب عند وقت المغادرة ومش بيتغير على طول الرحلة.
