# التعديلات (على نسخة المشروع اللي اترفعت كـ folder_structere.rar)

المشكلة: المشروع كان نصه متعدّل لجداول الداتا بيز بتاعة زميلك (users / routes بـ id رقم)
ونصه التاني لسه على التصميم القديم (UUID). النتيجة إنه مكانش بيشتغل على أي داتا بيز:
- على الباك أب الأصلي: `column "userId" does not exist` عند التشغيل، و `column "firstName" does not exist` عند signup.
- على داتا بيز فاضية: `foreign key constraint "user_sessions_userId_fkey" cannot be implemented`.

الحل: التطبيق ليه داتا بيز بتاعته (its_app) بجداوله، ومحطات زميلك بتتنسخ فيها (جدول transit_station_catalog بس)،
والباك أب الأصلي مبيتلمسش.

الملفات اللي اتغيّرت:
- src/db/model/user.model.js        id رجع UUID
- src/db/model/passenger.model.js   userId رجع UUID
- src/db/model/route.model.js       خط بين محطتين (id المحطة في الكتالوج، BIGINT)
- src/db/model/associations.js      ربط الـ route بالمحطة من غير FK (الكتالوج جدول قراءة بس)
- src/modules/booking/booking.service.js
      listStations بيقرا من الكتالوج (mode / line / q)، وبحث الرحلات بيقبل id المحطة كرقم
- src/main.js                       شيلنا app.listen التاني (كان هيعمل EADDRINUSE)
- src/db/seed-demo.js               (جديد) بيعمل خطوط ومركبات ورحلات تجريبية على محطات الكتالوج

اتمسح (ملفات قديمة بتتعارض مع الشكل ده):
- src/db/import-from-backup.js
- scripts/import-network.mjs
- src/COMPATIBILITY_PATCH_NOTES.md  (كان بيوصف تعديلات مش موجودة فعلاً في الملفات)

خطوات التشغيل في README-SETUP.md
