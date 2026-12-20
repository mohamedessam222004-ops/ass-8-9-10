// ARRIVE – language (English / العربية) and theme (light / dark).
// Load it FIRST in <head> on every page: it sets lang, dir and the theme before the page is drawn (no flash).
// Arabic: every visible English string is translated from the dictionary below, including text that pages
// add later (messages, buttons), and the layout switches to right-to-left. Elements with [data-no-i18n] are left alone.
(() => {
  const LANG_KEY = 'arrive_lang', THEME_KEY = 'arrive_theme';
  const lang = localStorage.getItem(LANG_KEY) === 'ar' ? 'ar' : 'en';
  const stored = localStorage.getItem(THEME_KEY);
  let theme = stored === 'dark' || stored === 'light' ? stored : (matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const root = document.documentElement;
  root.lang = lang; root.dir = lang === 'ar' ? 'rtl' : 'ltr'; root.dataset.theme = theme;

  // ---------------------------------------------------------------- dictionary (exact English text -> Arabic)
  const D = {
    // download page
    'Download the app – ARRIVE': 'حمّل التطبيق – ARRIVE', 'Get the app': 'حمّل التطبيق', 'ANDROID APP': 'تطبيق أندرويد', 'ARRIVE in your pocket': 'ARRIVE في جيبك', 'Plan trips, pay from your wallet, keep your QR tickets and get notified about every booking — all from your phone.': 'خطط رحلاتك، وادفع من محفظتك، وخلي تذاكرك بالـ QR معاك، وجيلك إشعار بكل حجز — كله من موبايلك.', 'Download for': 'حمّل لـ', 'Android': 'أندرويد', 'Version 1.1 · 14 MB · Android 7 or newer': 'الإصدار 1.1 · 14 ميجا · أندرويد 7 أو أحدث', 'On iPhone? Use ARRIVE in Safari:': 'عندك آيفون؟ استخدم ARRIVE من Safari:', 'open the website': 'افتح الموقع', '. It has everything the app has.': '. فيه كل اللي في التطبيق.', 'Scan with your phone': 'امسح الكود بموبايلك', 'Opens this page on your phone so you can download the app there.': 'بيفتح الصفحة دي على موبايلك عشان تحمّل التطبيق منه.', 'How to install': 'إزاي تسطّبه', 'Download the file': 'حمّل الملف', 'Tap “Download for Android”. The file is called ARRIVE.apk.': 'دوس "حمّل لـ أندرويد". اسم الملف ARRIVE.apk.', 'Open it': 'افتحه', 'From the download notification, or from the Files app → Downloads.': 'من إشعار التحميل، أو من تطبيق الملفات ← التنزيلات.', 'Allow this source': 'اسمح بالمصدر ده', 'If Android asks, tap Settings and turn on “Allow from this source”, then go back.': 'لو الأندرويد سألك، دوس الإعدادات وفعّل "السماح من هذا المصدر" وارجع.', 'Install': 'سطّب', 'Tap Install. If Google Play Protect warns about an unknown app, tap “More details” → “Install anyway”.': 'دوس تثبيت. لو Google Play Protect نبّهك إن التطبيق مش معروف، دوس "مزيد من التفاصيل" ← "التثبيت على أي حال".', 'Already have ARRIVE? Install the new file over it: your account stays signed in. Sign in with your email and password (Google sign-in works on the website only).': 'عندك ARRIVE قبل كده؟ سطّب الملف الجديد فوقه وحسابك هيفضل مسجل. سجّل دخول بالبريد وكلمة السر (الدخول بجوجل على الموقع بس).', 'Download for Android': 'حمّل لـ أندرويد', 'iPhone: use the website': 'آيفون: استخدم الموقع',
    // My Profile + tab bar
    'My Profile': 'حسابي', 'My Profile – ARRIVE': 'حسابي – ARRIVE', 'Your photo, your name and phone number, and your account.': 'صورتك واسمك ورقم موبايلك وحسابك.', 'Personal information': 'البيانات الشخصية', 'Full name': 'الاسم بالكامل', 'First and last name': 'الاسم الأول والأخير', 'Add a phone number, e.g. 01012345678': 'أضف رقم موبايل، مثلاً 01012345678', 'The email you sign in with cannot be changed.': 'البريد اللي بتسجل بيه مينفعش يتغير.', 'Save changes': 'احفظ التعديلات', 'Identity': 'الهوية', 'National ID': 'الرقم القومي', 'Sign-in method': 'طريقة الدخول', 'The date of birth and national ID are checked once and cannot be changed here.': 'تاريخ الميلاد والرقم القومي بيتراجعوا مرة واحدة ومينفعش يتغيروا من هنا.', 'Delete account': 'حذف الحساب', 'Your name, email, phone, national ID, photo and saved places are erased for good and you are signed out everywhere. Past payments are kept without your name, as the law requires.': 'اسمك وبريدك وموبايلك ورقمك القومي وصورتك وأماكنك المحفوظة بيتمسحوا نهائي، وبيتعمل خروج من كل الأجهزة. المدفوعات القديمة بتفضل من غير اسمك زي ما القانون بيطلب.', 'Delete my account': 'احذف حسابي', 'Delete your account?': 'تحذف حسابك؟', 'This cannot be undone.': 'الخطوة دي مينفعش ترجع فيها.', 'Your personal details and photo are erased.': 'بياناتك الشخصية وصورتك هيتمسحوا.', 'Saved places, saved cards, chats and notifications are deleted.': 'الأماكن والكروت المحفوظة والمحادثات والإشعارات هيتحذفوا.', 'Unpaid bookings are cancelled.': 'الحجوزات اللي مش مدفوعة هتتلغي.', 'Your password': 'كلمة السر', 'to confirm': 'للتأكيد', 'Keep my account': 'خلّي حسابي', 'Delete for good': 'احذف نهائي', 'Retake': 'صوّر تاني', 'Use photo': 'استخدم الصورة', 'Switch camera': 'بدّل الكاميرا', 'Take the photo': 'صوّر', 'Member since': 'عضو من', 'Not added yet': 'لسه متضافش', 'Google + password': 'جوجل + كلمة سر', 'Email + password': 'بريد + كلمة سر', 'Enter your first and last name': 'اكتب اسمك الأول والأخير', 'Enter 8-15 digits, e.g. 01012345678': 'اكتب من 8 لـ 15 رقم، مثلاً 01012345678', 'Enter your password': 'اكتب كلمة السر', 'Type DELETE in capital letters': 'اكتب DELETE بالحروف الكبيرة', 'Wrong password': 'كلمة السر غلط', 'Camera permission was denied. Allow the camera for ARRIVE in your browser or phone settings, then try again.': 'إذن الكاميرا اترفض. اسمح لـ ARRIVE بالكاميرا من إعدادات المتصفح أو الموبايل وجرّب تاني.', 'No camera was found on this device.': 'مفيش كاميرا على الجهاز ده.', 'The camera could not be opened.': 'الكاميرا مفتحتش.', 'Profile photo updated.': 'صورتك اتحدثت.', 'Profile photo removed.': 'صورتك اتشالت.', 'Your changes are saved.': 'التعديلات اتحفظت.', 'Nothing changed.': 'مفيش حاجة اتغيرت.', 'Phone number removed.': 'رقم الموبايل اتشال.', 'This picture could not be read. Try another one.': 'الصورة دي مش بتتقري. جرّب صورة تانية.', 'Choose a JPEG, PNG or WebP picture.': 'اختار صورة JPEG أو PNG أو WebP.', 'You have an upcoming paid trip. Cancel it from My Tickets first, then delete the account.': 'عندك رحلة مدفوعة لسه مجتش. الغيها من تذاكري الأول وبعدين احذف الحساب.', 'Each name must be 2-25 letters': 'كل اسم لازم يكون من 2 لـ 25 حرف', 'phone must be 8-15 digits': 'رقم الموبايل لازم يكون من 8 لـ 15 رقم', 'Your account was deleted.': 'حسابك اتحذف.',
    // profile photo (dashboard account menu)
    'Take a photo': 'التقط صورة', 'Upload a photo': 'ارفع صورة', 'Remove photo': 'احذف الصورة',
    'Profile photo updated': 'اتغيرت صورة البروفايل', 'Profile photo removed': 'اتشالت صورة البروفايل',
    'Saving your photo…': 'بنحفظ الصورة…', 'Choose a JPEG, PNG or WebP picture': 'اختار صورة JPEG أو PNG أو WebP',
    'Could not save the photo. Try again.': 'مقدرناش نحفظ الصورة. جرّب تاني.',
    // navigation / common
    'Home': 'الرئيسية', 'About': 'عن ARRIVE', 'Services': 'الخدمات', 'Features': 'المميزات', 'Contact': 'تواصل معنا',
    'Plan a Trip': 'خطط لرحلة', 'My Tickets': 'تذاكري', 'Wallet': 'المحفظة', 'Dashboard →': 'لوحة التحكم ←', 'Get Started →': 'ابدأ الآن ←',
    'Sign In →': 'تسجيل الدخول ←', 'Sign In': 'تسجيل الدخول', 'Sign Up': 'إنشاء حساب', 'Sign out': 'تسجيل الخروج', 'Menu': 'القائمة', 'Main': 'الرئيسية',
    'Close': 'إغلاق', 'Search': 'بحث', 'Change': 'تبديل', 'Swap': 'تبديل', 'Swap from and to': 'بدّل البداية والوجهة', 'Notifications': 'الإشعارات',
    'Sidebar': 'القائمة الجانبية', 'Trip tools': 'أدوات الرحلة', 'Settings': 'الإعدادات', 'Gate': 'البوابة', 'Station posters': 'ملصقات المحطات',
    'Smarter Transport. Better Tomorrow.': 'مواصلات أذكى. غدٌ أفضل.', '© 2026 ARRIVE. All rights reserved.': '© 2026 ARRIVE. جميع الحقوق محفوظة.',
    'Back to dashboard': 'رجوع للوحة التحكم', 'Use my location': 'استخدم موقعي', 'Loading…': 'جاري التحميل…', 'Loading your tickets…': 'جاري تحميل تذاكرك…',
    'Facebook': 'فيسبوك', 'Instagram': 'إنستجرام', 'LinkedIn': 'لينكدإن', 'Show password': 'إظهار كلمة المرور', 'Hide password': 'إخفاء كلمة المرور',
    // home page: user guide
    "User Guide": "دليل الاستخدام", "USER GUIDE": "دليل الاستخدام", "How to use ARRIVE": "إزاي تستخدم ARRIVE", "Everything you need, from your first sign-up to walking through the gate.": "كل اللي محتاجه، من أول ما تعمل حساب لحد ما تعدّي من البوابة.", "Create your account": "اعمل حسابك", "Tap “Get Started” and sign up with your email and a password, or with your Google account.": "دوس «ابدأ الآن» وسجّل بإيميلك وباسورد، أو بحساب جوجل.", "Complete your profile once: your name, phone number and the required details.": "كمّل بياناتك مرة واحدة: اسمك ورقم موبايلك والبيانات المطلوبة.", "Switch between English and Arabic, or light and dark mode, from the buttons at the top of the page.": "تقدر تغيّر بين العربي والإنجليزي، وبين الوضع النهاري والليلي، من الزراير اللي فوق في الصفحة.", "Plan and book a trip": "خطط واحجز رحلة", "Open “Plan a Trip” and type where you start and where you are going: a station or any place. You can also use your location or tap the map.": "افتح «خطط لرحلة» واكتب هتبدأ منين ورايح فين: محطة أو أي مكان. وتقدر كمان تستخدم موقعك أو تدوس على الخريطة.", "Choose a route: fastest, cheapest or fewest transfers. Every option shows each leg, the times and the total price.": "اختار الطريق: الأسرع أو الأرخص أو أقل تحويلات. كل اختيار بيوريك كل مواصلة والمواعيد والسعر الكلي.", "Book it: all the legs are booked together in one booking, and your seats are held for 15 minutes while you pay.": "احجز: كل المواصلات بتتحجز مع بعض في حجز واحد، ومقاعدك بتفضل محجوزالك 15 دقيقة لحد ما تدفع.", "Pay from your ARRIVE wallet or with a saved card.": "ادفع من محفظة ARRIVE أو بكارت متسجّل.", "Top up your wallet and manage your cards from the Wallet page.": "اشحن محفظتك وظبّط الكروت بتاعتك من صفحة المحفظة.", "Every paid trip earns you reward points.": "كل رحلة مدفوعة بتكسّبك نقاط مكافآت.", "Use your QR ticket": "استخدم تذكرة الـ QR", "After payment you get one QR code for the whole journey. You find it in “My Tickets”.": "بعد الدفع بيطلعلك كود QR واحد للرحلة كلها، وهتلاقيه في «تذاكري».", "Scan it once at the entry gate of your first station and once at the exit gate of your final station. When you change lines in between, no scan is needed.": "امسحه مرة واحدة على بوابة الدخول في أول محطة ومرة واحدة على بوابة الخروج في آخر محطة. ولما تغيّر من خط لخط في النص مش محتاج تعمل سكان.", "It works from 60 minutes before your first leg until 2 hours after your last arrival. Once you enter, it stays valid until you exit at your final station.": "بيشتغل من قبل أول مواصلة بـ 60 دقيقة لحد بعد آخر وصول بساعتين. وأول ما تدخل، بيفضل شغال لحد ما تخرج من آخر محطة.", "Scanning it with any phone camera opens your trip details. The access code inside it is encrypted: only ARRIVE gates can read it.": "لو عملت له اسكان بكاميرا أي موبايل هيفتح تفاصيل رحلتك. كود الدخول اللي جواه متشفّر، وبوابات ARRIVE بس هي اللي تقدر تقراه.", "You can save the QR as an image or print it. Do not share it: each QR is accepted for one entry and one exit only.": "تقدر تحفظ الـ QR كصورة أو تطبعه. ما تشاركوش مع حد: كل QR بيتقبل لدخول واحد وخروج واحد بس.", "Cancel and get your money back": "الغي الحجز واسترد فلوسك", "In “My Tickets”, tap Cancel. You can cancel at any time, as long as you have not entered the gate.": "من «تذاكري» دوس إلغاء. تقدر تلغي في أي وقت، طالما ما دخلتش من البوابة.", "Your money goes back to your ARRIVE wallet right away, and the QR stops working at the same moment.": "فلوسك بترجع محفظة ARRIVE على طول، والـ QR بيبطل في نفس اللحظة.", "Open the train page to book Egyptian National Railways trains: choose the train, the class and your seats.": "افتح صفحة القطارات واحجز قطارات السكة الحديد: اختار القطر والدرجة ومقاعدك.", "One QR code covers the whole trip, including the return.": "كود QR واحد للرحلة كلها، حتى العودة.", "Ask the assistant": "اسأل المساعد", "Tap the chat button at the bottom of any page and write what you need, in Arabic or English.": "دوس على زرار الشات اللي تحت في أي صفحة واكتب اللي محتاجه، عربي أو إنجليزي.", "The assistant suggests routes, books your trip, pays from your wallet and shows your ticket.": "المساعد بيقترحلك طرق، ويحجزلك، ويدفع من محفظتك، ويوريك تذكرتك.", "Android: download the ARRIVE app from the download page.": "أندرويد: حمّل تطبيق ARRIVE من صفحة التحميل.", "iPhone: use the website in Safari. It has everything the app has.": "آيفون: استخدم الموقع من Safari، فيه كل اللي في التطبيق.", "Download the app": "حمّل التطبيق",
    // home page
    'ARRIVE – Smarter Routes. Shorter Waits.': 'ARRIVE – طرق أذكى. انتظار أقل.', 'INTELLIGENT TRANSPORTATION SYSTEM': 'نظام النقل الذكي',
    'Smarter Routes. Shorter Waits.': 'طرق أذكى. انتظار أقل.', 'A More Connected City.': 'ومدينة أكثر ترابطاً.',
    'ARRIVE is an intelligent transportation system that uses real-time data, AI and smart technology to make travel easier, safer and more efficient for everyone.': 'ARRIVE نظام نقل ذكي بيستخدم البيانات اللحظية والذكاء الاصطناعي والتكنولوجيا الذكية عشان يخلّي التنقل أسهل وأأمن وأكفأ للجميع.',
    'Explore Features →': 'اكتشف المميزات ←', '▶ Our Services': '▶ خدماتنا', 'ABOUT ARRIVE': 'عن ARRIVE', 'The Future of Urban Mobility is Intelligent': 'مستقبل التنقل في المدن ذكي',
    "ARRIVE brings together advanced technology, data and connectivity to create a seamless transportation experience. From real-time tracking to optimized routes, we're building smarter, more sustainable cities — one journey at a time.": 'ARRIVE بيجمع التكنولوجيا المتقدمة والبيانات والاتصال عشان يقدّم تجربة تنقل سلسة. من التتبع اللحظي لأفضل الطرق، بنبني مدن أذكى وأكثر استدامة — رحلة ورا رحلة.',
    'Learn More →': 'اعرف أكتر ←', 'Connected city': 'مدينة مترابطة', 'Real-Time Tracking': 'تتبع لحظي', 'Real-Time Updates': 'تحديثات لحظية', 'Real-Time Coverage': 'تغطية لحظية',
    'Smarter Routes': 'طرق أذكى', 'Less Waiting Time': 'وقت انتظار أقل', 'Safe & Reliable': 'آمن وموثوق', 'Greener Cities': 'مدن أنظف', 'Greener Tomorrow': 'غدٌ أنظف',
    'Better Connectivity': 'ترابط أفضل', 'Connected Communities': 'مجتمعات مترابطة', 'Connected Platform': 'منصة واحدة متكاملة', 'Lower Emissions': 'انبعاثات أقل',
    'Safer Journeys': 'رحلات أأمن', 'Save Time': 'وفّر وقتك', 'Sustainable Transport': 'نقل مستدام', 'Pay Easily': 'ادفع بسهولة', 'Arrive On Time': 'اوصل في معادك',
    'Plan Your Journey': 'خطط لرحلتك', 'Plan Your Trip': 'خطط لرحلتك', 'Track in Real-Time': 'تابع لحظة بلحظة', 'AI-Powered Planning': 'تخطيط بالذكاء الاصطناعي',
    'Know exactly when your bus or train will arrive.': 'اعرف بالظبط إمتى الأتوبيس أو القطر هيوصل.', 'Smarter routes and better traffic predictions.': 'طرق أذكى وتوقعات أدق للزحمة.',
    'Your safety is our priority.': 'أمانك أولويتنا.', 'Cleaner cities, healthier lives.': 'مدن أنظف وحياة أصحّ.', 'More routes, more opportunities.': 'طرق أكتر وفرص أكتر.',
    'Seamless travel for people and places.': 'تنقل سلس للناس والأماكن.', 'More efficient transport means a cleaner planet.': 'نقل أكفأ يعني كوكب أنظف.',
    'Real-time alerts and smart monitoring.': 'تنبيهات لحظية ومتابعة ذكية.', 'See live updates on buses, trains and more.': 'شوف التحديثات اللحظية للأتوبيسات والقطارات وغيرهم.',
    'Use your preferred payment method.': 'ادفع بالطريقة اللي تريحك.', 'Get there faster, live better.': 'اوصل أسرع وعيش أحسن.', 'A smoother, faster and stress-free journey.': 'رحلة أسلس وأسرع ومن غير توتر.',
    'Enter your destination and get the best route options.': 'اكتب وجهتك وخد أفضل اختيارات الطرق.', 'Check your bus, train and route updates.': 'تابع تحديثات الأتوبيس والقطر والطريق.',
    'Find the best routes in seconds.': 'لاقي أفضل الطرق في ثواني.', 'Your data is always protected.': 'بياناتك دايماً محمية.', 'Get live tracking and arrival times.': 'تتبع لحظي ومواعيد وصول.',
    'AI-powered planning for your journey.': 'تخطيط رحلتك بالذكاء الاصطناعي.', 'Better transport for a sustainable city.': 'نقل أفضل لمدينة مستدامة.',
    'Real-Time Information at Your Fingertips': 'المعلومات اللحظية في إيدك', 'Track your bus, check arrival times, plan your route and get instant updates — all in one place.': 'تابع الأتوبيس، اعرف مواعيد الوصول، خطط لطريقك وخد التحديثات فوراً — كله في مكان واحد.',
    'YOUR JOURNEY, IN YOUR HAND': 'رحلتك في إيدك', 'Live vehicle tracking': 'تتبع المركبات لحظياً', 'Route planning': 'تخطيط الطريق', 'Service alerts': 'تنبيهات الخدمة',
    'Easy payment options': 'طرق دفع سهلة', 'Arriving in 2 min': 'هيوصل خلال دقيقتين', 'Route 12 · Downtown → Central Station': 'خط 12 · وسط البلد ← المحطة المركزية',
    'App Store': 'آب ستور', '▶ Google Play': '▶ جوجل بلاي', 'HOW IT WORKS': 'إزاي بيشتغل', 'Simple Steps. Smarter Travel.': 'خطوات بسيطة. تنقل أذكى.',
    'Smarter Transport. Stronger Communities.': 'مواصلات أذكى. مجتمعات أقوى.', 'OUR SERVICES': 'خدماتنا', 'Multiple Transport Options.': 'وسائل نقل متعددة.', 'One Smart System.': 'نظام ذكي واحد.',
    'ARRIVE brings together different modes of transportation to give you a faster, easier and more connected journey across the city.': 'ARRIVE بيجمع وسائل النقل المختلفة عشان يدّيك رحلة أسرع وأسهل وأكثر ترابطاً في كل المدينة.',
    // services
    'Services – ARRIVE': 'الخدمات – ARRIVE', 'Monorail': 'المونوريل', 'Bus': 'الأتوبيس', 'Metro': 'المترو', 'Trains': 'القطارات', 'Train': 'قطار',
    'Fast, comfortable and eco-friendly travel above the traffic. Our monorail connects key areas of the city with speed and reliability.': 'تنقل سريع ومريح وصديق للبيئة فوق الزحمة. المونوريل بيربط أهم مناطق المدينة بسرعة وثقة.',
    'Extensive coverage, frequent service and comfortable rides. Our bus network keeps you connected to every corner of the city.': 'تغطية واسعة ومواعيد متقاربة ورحلات مريحة. شبكة الأتوبيسات بتوصّلك لكل حتة في المدينة.',
    'Quick, safe and reliable. The metro gets you to your destination faster, with less crowding and greater convenience.': 'سريع وآمن وموثوق. المترو بيوصّلك أسرع، بزحمة أقل وراحة أكتر.',
    'Longer distances, more possibilities. Our train services offer comfort, space and efficiency for regional and intercity travel.': 'مسافات أطول وإمكانيات أكتر. القطارات بتقدّم راحة ومساحة وكفاءة للسفر بين المدن.',
    'Fast, eco-friendly and connected across key areas of the city.': 'سريع وصديق للبيئة ومتصل بأهم مناطق المدينة.', 'Extensive coverage, frequent service and comfortable rides.': 'تغطية واسعة ومواعيد متقاربة ورحلات مريحة.',
    'Quick, safe and reliable. The metro gets you to your destination faster.': 'سريع وآمن وموثوق. المترو بيوصّلك أسرع.', 'Longer distances, more possibilities. Comfortable, fast and efficient.': 'مسافات أطول وإمكانيات أكتر. مريح وسريع وكفء.',
    'View Routes →': 'شوف الخطوط ←', 'View All Services →': 'كل الخدمات ←', 'Select your route': 'اختار طريقك', 'Select your journey': 'اختار رحلتك',
    'Metro – select your route': 'المترو – اختار طريقك', 'Monorail – select your route': 'المونوريل – اختار طريقك', 'Bus – select your route': 'الأتوبيس – اختار طريقك', 'Trains – select your journey': 'القطارات – اختار رحلتك',
    '📍 From Station': '📍 من محطة', '📍 To Station': '📍 إلى محطة', '📍 From Stop': '📍 من محطة', '📍 To Stop': '📍 إلى محطة', '🎫 Train Category': '🎫 نوع القطار', '🚌 Bus Type': '🚌 نوع الأتوبيس',
    'Select departure station': 'اختار محطة القيام', 'Select arrival station': 'اختار محطة الوصول', 'Select departure stop': 'اختار محطة القيام', 'Select arrival stop': 'اختار محطة الوصول',
    'Select train category': 'اختار نوع القطار', 'Select bus type': 'اختار نوع الأتوبيس', '🔍 Find Route': '🔍 دوّر على طريق', 'Continue →': 'استمرار ←', 'Search trips →': 'ابحث عن رحلات ←', 'Type to search… / اكتب اسم المحطة': 'اكتب اسم المحطة…',
    'No station matches': 'مفيش محطة بالاسم ده', 'Loading stations…': 'جاري تحميل المحطات…', 'See routes & buy ticket →': 'شوف الطرق واشتري التذكرة ←', '💬 Ask the assistant': '💬 اسأل المساعد',
    'Please select both a departure and an arrival station.': 'اختار محطة القيام ومحطة الوصول.', 'Departure and arrival stations must be different.': 'لازم محطة القيام تختلف عن محطة الوصول.',
    'Cairo Metro (all lines)': 'مترو القاهرة (كل الخطوط)', 'Monorail (East & West Nile)': 'المونوريل (شرق وغرب النيل)', 'Egyptian National Railways (ENR)': 'السكة الحديد (ENR)',
    'High-Speed Rail': 'القطار السريع', 'Capital Light Rail (LRT)': 'القطار الخفيف (LRT)', 'BRT – Ring Road Bus Rapid Transit': 'الأتوبيس الترددي BRT – الطريق الدائري',
    'Choose stations →': 'اختار المحطات ←', '⬇ Save image': '⬇ حفظ الصورة', 'Tip: click the map to zoom in and out. Schematic map, not to scale.': 'دوس على الخريطة للتكبير والتصغير. خريطة توضيحية مش بالمقاس.',
    'Cairo Metro – all lines – route map': 'مترو القاهرة – كل الخطوط – خريطة', 'Rail network – route map': 'شبكة القطارات – خريطة', 'BRT network – route map': 'شبكة الأتوبيس الترددي – خريطة', 'Monorail – route map': 'المونوريل – خريطة',
    'The map image could not be loaded. Check that the images folder is next to this page.': 'مقدرناش نحمّل صورة الخريطة.',
    // sign in / up / reset
    'Sign In – ARRIVE': 'تسجيل الدخول – ARRIVE', 'Sign Up – ARRIVE': 'إنشاء حساب – ARRIVE', 'Reset Password – ARRIVE': 'إعادة تعيين كلمة المرور – ARRIVE',
    'WELCOME BACK': 'أهلاً بيك تاني', 'Sign In to ARRIVE': 'سجّل دخولك في ARRIVE', 'Access your account and stay connected with your journeys.': 'ادخل حسابك وتابع رحلاتك.',
    'Plan Your Journey ': 'خطط لرحلتك', 'Safe & Secure': 'آمن ومحمي', "Don't have an account?": 'معندكش حساب؟', 'Already have an account?': 'عندك حساب؟',
    'Email Address': 'البريد الإلكتروني', 'Password': 'كلمة المرور', 'Remember me': 'افتكرني', 'Forgot password?': 'نسيت كلمة المرور؟', 'or': 'أو',
    'JOIN ARRIVE': 'انضم لـ ARRIVE', 'Create Your Account': 'اعمل حسابك', 'Be part of a smarter, safer and more connected transportation system.': 'خليك جزء من منظومة نقل أذكى وأأمن وأكثر ترابطاً.',
    'Smarter Routes ': 'طرق أذكى', 'Full Name': 'الاسم بالكامل', 'Mobile number (optional)': 'رقم الموبايل (اختياري)', 'Mobile number': 'رقم الموبايل', 'Confirm Password': 'تأكيد كلمة المرور',
    'Password requirements': 'شروط كلمة المرور', '8+ characters': '8 حروف أو أكتر', 'Uppercase': 'حرف كبير', 'Lowercase': 'حرف صغير', 'Number': 'رقم', 'Special character': 'رمز',
    'Create Account →': 'اعمل الحساب ←', 'FORGOT PASSWORD': 'نسيت كلمة المرور', 'Choose a new password': 'اختار كلمة مرور جديدة',
    'Paste the reset code you received, then choose a new password. The code works once and expires after 15 minutes.': 'الزق كود إعادة التعيين اللي وصلك واختار كلمة مرور جديدة. الكود بيشتغل مرة واحدة وبينتهي بعد 15 دقيقة.',
    'Reset password': 'إعادة تعيين كلمة المرور', 'Remembered it?': 'افتكرتها؟', 'Reset code': 'كود إعادة التعيين', 'New password': 'كلمة المرور الجديدة', 'Confirm new password': 'تأكيد كلمة المرور الجديدة',
    'Change password →': 'غيّر كلمة المرور ←', 'Continue with Google': 'المتابعة بحساب جوجل',
    'Account created successfully! Redirecting you to sign in…': 'الحساب اتعمل! بنحوّلك لتسجيل الدخول…', 'Account created successfully. Please sign in.': 'الحساب اتعمل. سجّل دخولك.',
    'Your password was changed. Sign in with the new password.': 'كلمة المرور اتغيرت. سجّل دخولك بالجديدة.', 'Please sign in to continue.': 'سجّل دخولك عشان تكمّل.',
    'Signed in! Taking you to your dashboard…': 'تم تسجيل الدخول! بنحوّلك للوحة التحكم…', 'Incorrect email or password. Please try again.': 'البريد أو كلمة المرور غلط. حاول تاني.',
    'Too many attempts. Please wait a minute and try again.': 'محاولات كتير. استنى دقيقة وحاول تاني.', 'Something went wrong. Please try again.': 'حصلت مشكلة. حاول تاني.',
    'Please fix the highlighted fields.': 'صلّح الخانات المعلّمة.', 'Please fill in all fields correctly.': 'املأ كل الخانات صح.', 'Full name is required.': 'الاسم مطلوب.',
    'Enter a valid name (letters and spaces).': 'اكتب اسم صحيح (حروف ومسافات).', 'Email address is required.': 'البريد الإلكتروني مطلوب.', 'Enter a valid email address.': 'اكتب بريد إلكتروني صحيح.',
    'Enter a valid phone number, for example 01012345678.': 'اكتب رقم موبايل صحيح، مثلاً 01012345678.', 'Password is required.': 'كلمة المرور مطلوبة.',
    'Use 8+ characters with upper, lower, a number and a special character.': 'استخدم 8 حروف أو أكتر فيها حرف كبير وصغير ورقم ورمز.', 'Password is too long (128 characters maximum).': 'كلمة المرور طويلة (أقصى حد 128).',
    'Please confirm your password.': 'أكّد كلمة المرور.', 'Passwords do not match.': 'كلمتين المرور مش زي بعض.', 'Email already registered.': 'البريد ده متسجل قبل كده.',
    'This email is already registered. Please sign in.': 'البريد ده متسجل قبل كده. سجّل دخولك.', 'Could not create your account.': 'مقدرناش نعمل الحساب.', 'Enter your email first.': 'اكتب بريدك الأول.',
    'Type your email address above, then click "Forgot password?" again.': 'اكتب بريدك فوق، وبعدها دوس "نسيت كلمة المرور؟" تاني.', 'Paste the 64-character reset code.': 'الزق كود إعادة التعيين (64 حرف).',
    'Could not reset the password.': 'مقدرناش نغيّر كلمة المرور.', 'Google sign-in is not available right now.': 'الدخول بجوجل مش متاح دلوقتي.',
    'This email already has a password account. Sign in with your email and password.': 'البريد ده عليه حساب بكلمة مرور. ادخل بالبريد وكلمة المرور.',
    'Signing in with Google…': 'جاري الدخول بجوجل…', 'Your account is deactivated. Please contact support.': 'حسابك موقوف. تواصل مع الدعم.',
    // dashboard
    'Dashboard – ARRIVE': 'لوحة التحكم – ARRIVE', 'Search for routes, stations or destinations...': 'دوّر على طرق أو محطات أو أماكن...', 'Good to see you,': 'أهلاً،', 'there!': '!',
    'Your Journey,': 'رحلتك،', 'Our Priority': 'أولويتنا', 'Plan, track and explore the best transport options across the city — all in one place.': 'خطط وتابع واكتشف أفضل وسائل النقل في المدينة — كله في مكان واحد.',
    'Find the best route →': 'لاقي أفضل طريق ←', 'Ask the Assistant': 'اسأل المساعد', 'Top Up Wallet': 'اشحن المحفظة', 'Your QR codes →': 'أكواد QR بتاعتك ←', 'My Trips': 'رحلاتي',
    'Wallet & Payments': 'المحفظة والمدفوعات', 'Station Gate': 'بوابة المحطة', 'A Greener Tomorrow': 'غدٌ أنظف', 'Choose public transport and help reduce carbon emissions.': 'اختار المواصلات العامة وساعد في تقليل الانبعاثات.',
    'Nearby Services': 'الخدمات القريبة', 'Cairo, Egypt': 'القاهرة، مصر', 'Quick Route': 'طريق سريع', 'Your Location': 'موقعك', 'Destination': 'الوجهة', 'Find Route →': 'دوّر على طريق ←',
    'Live Map': 'الخريطة', 'View Full Map →': 'الخريطة كاملة ←', 'Live transport map': 'خريطة النقل', 'Zoom in': 'تكبير', 'Zoom out': 'تصغير', 'My Upcoming Trips': 'رحلاتي الجاية', 'View All →': 'الكل ←',
    'Saved Places': 'الأماكن المحفوظة', 'Name (Home, Work…)': 'الاسم (البيت، الشغل…)', 'Station': 'المحطة', 'Place name': 'اسم المكان', 'Save place': 'احفظ المكان',
    'No upcoming trips. Plan one or ask the assistant.': 'مفيش رحلات جاية. خطط لرحلة أو اسأل المساعد.', 'Save Home or Work to plan in one tap (and say "من البيت" to the assistant).': 'احفظ البيت أو الشغل عشان تخطط بضغطة (وقول للمساعد "من البيت").',
    'No new notifications': 'مفيش إشعارات جديدة', 'Enter a destination first': 'اكتب الوجهة الأول', 'Using your current location': 'هنستخدم موقعك الحالي', 'Location is not available in this browser': 'المتصفح مش بيدعم تحديد الموقع',
    'Location permission was denied': 'إذن الموقع اترفض', 'Enter a name and a station': 'اكتب اسم ومحطة', 'Station gate': 'بوابة المحطة', 'Account': 'الحساب',
    // planner / checkout
    'Plan & Buy Ticket – ARRIVE': 'خطط واشتري تذكرة – ARRIVE', 'Plan your trip': 'خطط لرحلتك', 'Metro, monorail, light rail, BRT and trains in one ticket. One QR code for the whole journey.': 'مترو ومونوريل وقطار خفيف وأتوبيس ترددي وقطارات بتذكرة واحدة. كود QR واحد للرحلة كلها.',
    '1. Where are you going?': '1. رايح فين؟', 'From': 'من', 'To': 'إلى', 'Station name, e.g. Helwan or حلوان': 'اسم المحطة، مثلاً حلوان', 'e.g. Attaba or العتبة': 'مثلاً العتبة',
    'When': 'إمتى', 'Leave now': 'دلوقتي', 'Choose a time…': 'اختار وقت…', 'I prefer': 'أفضّل', 'Best overall (AI)': 'الأنسب (AI)', 'Cheapest': 'الأرخص', 'Fastest': 'الأسرع', 'Fewest transfers': 'أقل تحويلات', 'Route priority': 'أولوية الرحلة', 'Train Tickets – ARRIVE': 'تذاكر القطارات – ARRIVE', 'Book train tickets': 'حجز تذاكر القطارات', 'Egyptian National Railways: Talgo, VIP, Spanish, French, A/C and sleeper trains. Choose your train, class and seats.': 'السكة الحديد المصرية: تالجو وVIP والإسباني والفرنساوي والمكيف وعربات النوم. اختار القطار والدرجة والمقاعد.', 'Search': 'البحث', 'Choose train': 'اختيار القطار', 'Seats and passengers': 'المقاعد والركاب', 'Pay': 'الدفع', 'One way': 'ذهاب فقط', 'Round trip': 'ذهاب وعودة', 'From station': 'من محطة', 'To station': 'إلى محطة', 'Departure date': 'تاريخ السفر', 'Return date': 'تاريخ العودة', 'Passengers': 'عدد الركاب', 'Class': 'الدرجة', 'Train number': 'رقم القطار', 'Search trains': 'ابحث عن القطارات', 'Sort by': 'ترتيب حسب', 'Departure': 'ميعاد القيام', 'Free': 'متاح', 'Taken': 'محجوز', 'Your seat': 'مقعدك', 'Your trip': 'رحلتك', 'Total': 'الإجمالي', 'Choose your seats': 'اختار المقاعد', 'Booking steps': 'خطوات الحجز', 'Trip type': 'نوع الرحلة', 'Coaches': 'العربات', 'Your seats are held for a few minutes while you pay. One QR code covers the whole trip (and the return).': 'المقاعد بتتحجزلك كام دقيقة لحد ما تدفع. كود QR واحد للرحلة كلها (والعودة).', '🚆 Choose a train & book →': '🚆 اختار القطار واحجز ←', 'Station or place, e.g. Helwan or حلوان': 'محطة أو مكان، مثلاً حلوان', 'Station or place, e.g. Attaba or مول مصر': 'محطة أو مكان، مثلاً العتبة أو مول مصر', 'Use my location (live)': 'استخدم موقعي (مباشر)', 'Search any place by name': 'ابحث عن أي مكان بالاسم', 'Map of Egypt': 'خريطة مصر', '⏱ Fastest': '⏱ الأسرع', '💰 Cheapest': '💰 الأوفر', '🔄 Fewest transfers': '🔄 أقل تحويلات', 'Tap the map to set:': 'اضغط على الخريطة لتحديد:', 'Start A': 'البداية A', 'Destination B': 'الوجهة B', '● Live location is on: routes refresh automatically as you move.': '● تتبع الموقع مباشر: المسارات بتتحدّث تلقائيًا وانت بتتحرك.', 'Where do you start? Type a station or place, use 📍, or tap the map.': 'هتبدأ منين؟ اكتب محطة أو مكان، أو استخدم 📍، أو اضغط على الخريطة.', 'Where do you want to go? Type a station or place, or tap the map.': 'رايح فين؟ اكتب محطة أو مكان، أو اضغط على الخريطة.',
    'Departure time': 'وقت التحرك', 'Smart ranking by the ARRIVE AI (falls back to the standard planner if it is offline)': 'ترتيب ذكي بالذكاء الاصطناعي (ولو مش متاح هنستخدم المخطط العادي)',
    'Find routes': 'دوّر على طرق', 'Finding the best routes…': 'بندوّر على أفضل الطرق…', '2. Choose a route': '2. اختار الطريق', '3. Payment method': '3. طريقة الدفع',
    'ARRIVE wallet': 'محفظة ARRIVE', 'Saved method': 'وسيلة محفوظة', 'New card': 'كارت جديد', 'Mobile wallet': 'محفظة موبايل', 'Saved payment method': 'وسيلة الدفع المحفوظة',
    'Name on card': 'الاسم على الكارت', 'Card number': 'رقم الكارت', 'Expiry': 'تاريخ الانتهاء', 'Security code': 'كود الأمان', 'Choose your wallet': 'اختار محفظتك', 'MM/YY': 'شهر/سنة',
    'Vodafone Cash': 'فودافون كاش', 'Orange Cash': 'أورانج كاش', 'e& money': 'e& money', 'WE Pay': 'وي باي', 'InstaPay': 'إنستاباي',
    'Choose a route first': 'اختار طريق الأول', 'Processing payment…': 'جاري الدفع…', 'Order summary': 'ملخص الطلب', 'Search for a route and pick one to see the fare.': 'دوّر على طريق واختاره عشان تشوف السعر.',
    'Routes': 'الطرق', 'Departure': 'التحرك', 'Arrival': 'الوصول', 'Transfers': 'التحويلات', 'Total': 'الإجمالي', 'Prefer to chat?': 'تحب تتكلم مع المساعد؟', 'Ask the ARRIVE assistant 💬': 'اسأل مساعد ARRIVE 💬',
    'One QR code for the whole trip: scan it at the entry gate of your first station and at the exit gate of your final station (no scan when you change lines). It opens 30 minutes before your first departure.': 'كود QR واحد للرحلة كلها: امسحه على بوابة الدخول في أول محطة وبوابة الخروج في آخر محطة (من غير سكان لما تغيّر الخط). بيشتغل قبل أول تحرك بنص ساعة.',
    '🔒 Card details are turned into a secure token in your browser. ARRIVE\'s server only receives the token and saves the card type and last 4 digits, never the full number or the security code.': '🔒 بيانات الكارت بتتحول لرمز آمن جوه المتصفح. سيرفر ARRIVE بياخد الرمز بس وبيحفظ نوع الكارت وآخر 4 أرقام، عمره ما بيشوف الرقم كامل أو كود الأمان.',
    'Sandbox payments – no real money is taken.': 'دفع تجريبي – مفيش فلوس حقيقية بتتخصم.', 'Approved card: 4242 4242 4242 4242': 'كارت مقبول: 4242 4242 4242 4242', 'Declined card: 4000 0000 0000 0002': 'كارت مرفوض: 4000 0000 0000 0002',
    'No funds: 4000 0000 0000 9995': 'كارت من غير رصيد: 4000 0000 0000 9995', 'Any future date and any 3-digit code.': 'أي تاريخ جاي وأي 3 أرقام.', 'Wallet: any 01xxxxxxxxx number (01000000000 is declined).': 'المحفظة: أي رقم 01xxxxxxxxx (الرقم 01000000000 بيترفض).',
    'The fare is taken from your ARRIVE wallet balance.': 'السعر بيتخصم من رصيد محفظة ARRIVE.', 'Top up wallet': 'اشحن المحفظة', 'Top up wallet →': 'اشحن المحفظة ←',
    '⭐ Recommended': '⭐ الأنسب', '⚡ Fastest': '⚡ الأسرع', '💰 Cheapest': '💰 الأرخص', '🔁 Fewest transfers': '🔁 أقل تحويلات', '⚖ Best balanced': '⚖ متوازن',
    'Where do you start? Type a station or use 📍.': 'هتبدأ منين؟ اكتب محطة أو استخدم 📍.', 'Where do you want to go?': 'رايح فين؟', 'Choose a departure time.': 'اختار وقت التحرك.',
    'Getting your location…': 'بنحدد موقعك…', 'Your browser cannot share its location. Type the nearest station instead.': 'المتصفح مش بيقدر يحدد موقعك. اكتب أقرب محطة.',
    'Location permission was denied. Type the nearest station instead.': 'إذن الموقع اترفض. اكتب أقرب محطة.', '📍 My current location': '📍 موقعي الحالي',
    'No connection was found between these places. Try a nearby station.': 'مفيش طريق بين المكانين دول. جرّب محطة قريبة.', 'Could not search for routes.': 'مقدرناش ندوّر على طرق.',
    'This route cannot be booked online yet.': 'الطريق ده مينفعش يتحجز أونلاين لسه.', 'ℹ Some stations on this route have not officially opened yet.': 'ℹ في محطات على الطريق ده لسه متفتحتش رسمياً.',
    'Please check your payment details.': 'راجع بيانات الدفع.', 'Payment failed. Please try again.': 'الدفع منجحش. حاول تاني.', 'Prices and times were updated, please choose your route again.': 'الأسعار والمواعيد اتحدثت، اختار طريقك تاني.',
    'The bank declined the card.': 'البنك رفض الكارت.', 'The card does not have enough funds.': 'الكارت مفيهوش رصيد كفاية.', 'Your wallet balance is not enough.': 'رصيد محفظتك مش كفاية.',
    'This card has expired.': 'الكارت ده منتهي.', 'The card could not be verified.': 'مقدرناش نتحقق من الكارت.', 'Complete your payment': 'كمّل الدفع', 'Your seats are held until the payment is done.': 'مكانك محجوز لحد ما تدفع.',
    'The hold has expired. Please search again.': 'مدة الحجز خلصت. دوّر تاني.', 'Booking': 'الحجز', 'Enter the name on the card.': 'اكتب الاسم اللي على الكارت.', 'Enter a valid card number.': 'اكتب رقم كارت صحيح.',
    'Only Visa, Mastercard and Meeza cards are accepted.': 'بنقبل فيزا وماستركارد وميزة بس.', 'Use MM/YY.': 'اكتبها كده: شهر/سنة.', 'Enter the 3 or 4 digit code.': 'اكتب الكود (3 أو 4 أرقام).',
    'Choose your wallet.': 'اختار محفظتك.', 'Enter a valid Egyptian mobile number (01xxxxxxxxx).': 'اكتب رقم موبايل مصري صحيح (01xxxxxxxxx).', 'direct': 'مباشر',
    // tickets
    'My Tickets – ARRIVE': 'تذاكري – ARRIVE', 'One QR code per journey: show it at the entry gate of your first station and the exit gate of your final station.': 'كود QR واحد لكل رحلة: وريه على بوابة الدخول في أول محطة وبوابة الخروج في آخر محطة.',
    'Waiting for payment': 'مستني الدفع', 'Journeys': 'الرحلات', 'Plan another trip': 'خطط لرحلة تانية', 'No tickets yet': 'مفيش تذاكر لسه', 'Plan a trip or ask the assistant to book one for you.': 'خطط لرحلة أو خلّي المساعد يحجزلك.',
    'Pay now': 'ادفع دلوقتي', 'Cancel': 'إلغاء', '✖ Cancel': '✖ إلغاء', '⬇ Save QR': '⬇ حفظ الكود', '🖨 Print': '🖨 طباعة', 'Valid now': 'صالحة دلوقتي', 'On board': 'جوه المواصلة', 'Completed': 'خلصت',
    'Expired': 'منتهية', 'Cancelled': 'ملغية', '✔ done': '✔ خلص', '● on board': '● جوه المواصلة', 'How was your trip?': 'رحلتك كانت عاملة إيه؟', 'Tell us about your trip (optional)': 'احكيلنا عن رحلتك (اختياري)',
    'Send rating': 'ابعت التقييم', 'Thanks for your rating': 'شكراً على تقييمك', 'Choose 1 to 5 stars first.': 'اختار من نجمة لـ 5 الأول.', 'Journey QR code': 'كود QR للرحلة',
    'Payment successful! Your ticket is ready. Show the QR code at the station gate.': 'الدفع تم! تذكرتك جاهزة. وري الكود على بوابة المحطة.', 'Booking cancelled. Any payment was refunded to your wallet.': 'الحجز اتلغى، وأي مبلغ مدفوع رجع محفظتك.',
    'Cancel this booking? If it was paid, the money goes back to your ARRIVE wallet.': 'تلغي الحجز ده؟ لو مدفوع الفلوس هترجع محفظتك.',
    // wallet
    'Wallet & Payments – ARRIVE': 'المحفظة والمدفوعات – ARRIVE', 'Top up once and pay for any trip in one tap. Refunds from cancelled trips come back here instantly.': 'اشحن مرة وادفع أي رحلة بضغطة. فلوس الرحلات الملغية بترجع هنا على طول.',
    '← Back to your trip': '→ رجوع لرحلتك', 'Current balance': 'الرصيد الحالي', 'ARRIVE wallet · EGP': 'محفظة ARRIVE · جنيه', 'Top up': 'اشحن', 'Amount (EGP 10 – 5,000)': 'المبلغ (من 10 لـ 5,000 جنيه)', 'Pay with': 'ادفع بـ',
    'Sandbox – no real money.': 'تجريبي – مفيش فلوس حقيقية.', 'Approved card 4242 4242 4242 4242 · declined 4000 0000 0000 0002 · no funds 4000 0000 0000 9995.': 'مقبول 4242 4242 4242 4242 · مرفوض 4000 0000 0000 0002 · من غير رصيد 4000 0000 0000 9995.',
    'Saved payment methods': 'وسائل الدفع المحفوظة', 'Cards are stored by the payment gateway as a token. ARRIVE keeps only the type and the last 4 digits.': 'الكروت بتتحفظ عند بوابة الدفع كرمز. ARRIVE بيحفظ النوع وآخر 4 أرقام بس.',
    'Recent activity': 'آخر العمليات', 'No activity yet.': 'مفيش عمليات لسه.', 'No saved methods yet. A card you use for a top up or a trip is saved here.': 'مفيش وسائل محفوظة. أي كارت تستخدمه في الشحن أو الدفع بيتحفظ هنا.',
    'Make default': 'خليه الأساسي', 'Default': 'الأساسي', 'Remove': 'حذف', 'Remove this payment method?': 'تحذف وسيلة الدفع دي؟', 'Default method updated.': 'الوسيلة الأساسية اتغيرت.', 'Payment method removed.': 'وسيلة الدفع اتحذفت.',
    'Wallet top up': 'شحن المحفظة', 'Trip payment': 'دفع رحلة', 'Refund (cancelled trip)': 'استرجاع (رحلة ملغية)', 'Top up failed.': 'الشحن منجحش.', 'Processing…': 'جاري التنفيذ…', 'Enter an amount between 10 and 5,000.': 'اكتب مبلغ من 10 لـ 5,000.',
    // gate + poster
    'Station Gate – ARRIVE': 'بوابة المحطة – ARRIVE', 'Station Gate – Ticket Check': 'بوابة المحطة – فحص التذاكر', 'Gate settings': 'إعدادات البوابة', 'Entry': 'دخول', 'Exit': 'خروج',
    'This station': 'المحطة دي', 'Any station (no station check)': 'أي محطة (من غير فحص المحطة)', 'Scan': 'المسح', 'Scanner input': 'قراءة الماسح', 'Check': 'افحص', '📷 Use camera': '📷 استخدم الكاميرا', '⏹ Stop camera': '⏹ وقّف الكاميرا',
    'Scan or paste the ticket code, then press Enter': 'امسح أو الزق كود التذكرة واضغط Enter', 'Waiting for a ticket…': 'مستني تذكرة…', 'Recent scans': 'آخر المسحات', 'No scans yet': 'مفيش مسحات لسه', 'Checking…': 'جاري الفحص…',
    '✔ VALID – OPEN GATE': '✔ صالحة – افتح البوابة', '✔ EXIT OK – OPEN GATE': '✔ خروج سليم – افتح البوابة', '✖ INVALID QR CODE': '✖ كود غير صالح', '⚠ ALREADY INSIDE': '⚠ جوه بالفعل', '⚠ ALREADY ENTERED': '⚠ دخل قبل كده',
    '⚠ ALREADY USED': '⚠ مستخدمة', '⚠ JOURNEY COMPLETED': '⚠ الرحلة خلصت', '⚠ NO ENTRY SCANNED': '⚠ مفيش مسح دخول', '✖ WRONG STATION': '✖ محطة غلط', '⏳ TOO EARLY': '⏳ بدري', '⌛ EXPIRED': '⌛ منتهية',
    '⌛ RIDE TOO LONG': '⌛ الرحلة طولت', '✖ NOT VALID': '✖ غير صالحة', '✖ NOT PAID': '✖ مش مدفوعة', '✖ UNKNOWN TICKET': '✖ تذكرة غير معروفة', '✖ REJECTED': '✖ مرفوضة', '✖ SERVER UNAVAILABLE': '✖ السيرفر مش متاح',
    'This is not a valid ARRIVE ticket.': 'دي مش تذكرة ARRIVE صالحة.', 'Entry was already scanned: scan the exit first.': 'الدخول اتمسح قبل كده: امسح الخروج الأول.', 'This ticket was already scanned at an entry gate.': 'التذكرة دي اتمسحت على بوابة دخول قبل كده.',
    'Entry and exit are done for this ticket.': 'الدخول والخروج خلصوا للتذكرة دي.', 'All legs of this journey were already used.': 'كل مقاطع الرحلة اتستخدمت.', 'This passenger did not scan at an entry gate.': 'الراكب ده ممسحش على بوابة الدخول.',
    'The ticket validity window has ended.': 'مدة صلاحية التذكرة خلصت.', 'The ride time limit was exceeded.': 'الرحلة عدّت المدة المسموحة.', 'The booking was cancelled or is not confirmed.': 'الحجز اتلغى أو مش مؤكد.',
    'The payment for this booking is not confirmed.': 'الدفع للحجز ده مش مؤكد.', 'This ticket does not exist.': 'التذكرة دي مش موجودة.',
    'Station QR – ARRIVE': 'QR المحطة – ARRIVE', 'Station QR Code': 'كود QR للمحطة', 'Print this QR code at a station. Passengers scan it with their phone to buy a ticket.': 'اطبع الكود ده في المحطة. الركاب يمسحوه بالموبايل ويشتروا تذكرة.',
    'Your website address': 'عنوان موقعك', 'Service': 'الخدمة', 'Type': 'النوع', 'All lines': 'كل الخطوط', 'All stations (passenger picks)': 'كل المحطات (الراكب يختار)', 'Download PNG': 'تحميل PNG', 'Download SVG': 'تحميل SVG',
    'Print poster': 'اطبع الملصق', 'Scan with your phone camera': 'امسحه بكاميرا الموبايل', 'ARRIVE · Smarter Transport. Better Tomorrow.': 'ARRIVE · مواصلات أذكى. غدٌ أفضل.',
    'This address only works on this computer. Use the public address of your website so phones can open it.': 'العنوان ده بيشتغل على الجهاز ده بس. استخدم عنوان موقعك العام عشان الموبايلات تفتحه.',
    'Enter your website address, for example https://your-website.com': 'اكتب عنوان موقعك، مثلاً https://your-website.com', 'Buy your ticket': 'اشتري تذكرتك',
    'Only station staff (admin accounts) can open the gate page.': 'صفحة البوابة لموظفي المحطة (حسابات الأدمن) بس.',
    // transport modes / lines
    '🚇 Metro': '🚇 مترو', '🚝 Monorail': '🚝 مونوريل', '🚈 Light Rail': '🚈 قطار خفيف', '🚌 BRT Bus': '🚌 أتوبيس ترددي', '🚄 High-Speed Rail': '🚄 قطار سريع', '🚆 Train': '🚆 قطار',
    'BRT Bus': 'الأتوبيس الترددي', 'Light Rail (LRT)': 'القطار الخفيف (LRT)', 'Trains (ENR)': 'القطارات (ENR)',
    // forgot password (3 pages + OTP)
    'Forgot Password – ARRIVE': 'نسيت كلمة المرور – ARRIVE', 'Check Your Email – ARRIVE': 'افحص بريدك – ARRIVE', 'New Password – ARRIVE': 'كلمة مرور جديدة – ARRIVE',
    'Email': 'الإيميل', 'Code': 'الكود', 'Forgot your password?': 'نسيت كلمة المرور؟', 'Enter the email of your account and we will send you a 6-digit code.': 'اكتب إيميل حسابك وهنبعتلك كود من 6 أرقام.',
    'Send code →': 'ابعت الكود ←', 'Back to sign in': 'رجوع لتسجيل الدخول', 'Check your email': 'افحص بريدك الإلكتروني', 'We sent a 6-digit code to': 'بعتنالك كود من 6 أرقام على',
    'Verify code →': 'تأكيد الكود ←', "Didn't get it? Check your spam folder or": 'موصلكش؟ بص في الـ Spam أو', 'Resend code': 'ابعت كود جديد', 'Use another email': 'استخدم إيميل تاني',
    "Your code is verified. Pick a strong password you don't use anywhere else.": 'الكود اتأكد. اختار كلمة مرور قوية مش بتستخدمها في أي مكان تاني.',
    'Enter the 6-digit code from the email': 'اكتب الكود اللي من 6 أرقام اللي في الإيميل', 'Too many wrong codes. Request a new code': 'محاولات غلط كتير. اطلب كود جديد',
    'This code has expired. Request a new code': 'الكود ده انتهى. اطلب كود جديد', 'A new code was sent. Check your email.': 'بعتنا كود جديد. افحص بريدك.', '6-digit code': 'كود من 6 أرقام',
    'Wrong code': 'الكود غلط', 'Code verified': 'الكود اتأكد',
    // onboarding (mandatory profile)
    'Complete your profile – ARRIVE': 'كمّل بياناتك – ARRIVE', 'Complete your profile': 'كمّل بياناتك', 'One time only: we need a few details before your first booking.': 'مرة واحدة بس: محتاجين شوية بيانات قبل أول حجز.',
    'Your details': 'بياناتك', 'Payment method': 'وسيلة الدفع', 'Full name (as on your ID)': 'الاسم بالكامل (زي البطاقة)', 'Date of birth': 'تاريخ الميلاد', 'Age': 'السن',
    'National ID number (14 digits)': 'الرقم القومي (14 رقم)', 'Your national ID is encrypted. Only the last 4 digits are ever shown.': 'الرقم القومي بيتحفظ متشفر، وبيظهر منه آخر 4 أرقام بس.',
    'Save and continue': 'احفظ وكمّل', 'You already have a saved payment method.': 'عندك وسيلة دفع محفوظة بالفعل.', 'Card': 'كارت', 'Finish': 'إنهاء', '← Back': 'رجوع →',
    'Enter your first and last name.': 'اكتب اسمك الأول واسم العيلة.', 'Enter your date of birth.': 'اكتب تاريخ ميلادك.', 'Passengers must be at least 10 years old.': 'لازم سن الراكب 10 سنين على الأقل.',
    'National ID must be 14 digits': 'الرقم القومي لازم يكون 14 رقم', 'National ID must start with 2 or 3': 'الرقم القومي لازم يبدأ بـ 2 أو 3',
    'National ID must be 14 digits and start with 2 or 3': 'الرقم القومي لازم يكون 14 رقم ويبدأ بـ 2 أو 3',
    'The birth date inside the national ID is not valid': 'تاريخ الميلاد اللي جوه الرقم القومي مش صحيح', 'The governorate code inside the national ID is not valid': 'كود المحافظة في الرقم القومي مش صحيح',
    'The national ID does not match your date of birth': 'الرقم القومي مش مطابق لتاريخ ميلادك', 'This national ID is already registered on another account': 'الرقم القومي ده متسجل على حساب تاني',
    'Please complete the missing details.': 'كمّل البيانات الناقصة.', 'All set! Taking you to ARRIVE…': 'تمام! بندخّلك على ARRIVE…', 'Admin panel': 'لوحة الأدمن',
    'Enter your first and last name (2-25 letters each)': 'اكتب الاسم الأول واسم العيلة (من 2 لـ 25 حرف)', 'The name can only contain letters': 'الاسم لازم يكون حروف بس',
    'Complete your profile first (name, age, national ID and a payment method)': 'كمّل بياناتك الأول (الاسم والسن والرقم القومي ووسيلة دفع)',
    'dateOfBirth must be a valid past date (YYYY-MM-DD)': 'تاريخ الميلاد مش صحيح',
    // loyalty
    '⭐ Reward points': '⭐ نقاط المكافأة', 'points': 'نقطة', '⭐ Reward points bonus': '⭐ مكافأة النقاط',
    'Every ticket = 10 points. Every 100 points = EGP 10 added to your wallet automatically.': 'كل تذكرة = 10 نقاط. وكل 100 نقطة = 10 ج.م بتنزل في محفظتك أوتوماتيك.',
    // backend messages (shown in banners)
    'Invalid email or password': 'البريد أو كلمة المرور غلط', 'This proposal has expired, please search again': 'الاقتراح ده انتهى، دوّر تاني', 'Invalid proposal': 'اقتراح غير صالح',
    'Booking hold has expired, please book again': 'مدة الحجز خلصت، احجز تاني', 'Booking not found': 'الحجز مش موجود', 'This journey is already booked': 'الرحلة دي اتحجزت قبل كده',
    'Email exists with another provider': 'البريد ده عليه حساب بطريقة دخول تانية', 'Invalid Google token': 'جوجل مقدرش يأكد حسابك', 'Account is deactivated': 'الحساب موقوف',
    'from and to must be different places': 'لازم البداية تختلف عن الوجهة', 'Too many failed payment attempts for this booking': 'محاولات دفع فاشلة كتير للحجز ده', 'Booking is already paid': 'الحجز مدفوع بالفعل',
    'This payment method is already saved': 'وسيلة الدفع دي محفوظة بالفعل', 'Your session has ended. Please sign in again.': 'الجلسة خلصت. سجّل دخولك تاني.', 'Please sign in again.': 'سجّل دخولك تاني.', 'Please sign in.': 'سجّل دخولك.',
  };

  const NUM = '[\\d.,]+';
  const money = n => `${n} ج.م`;
  const legs = n => (Number(n) === 1 ? 'مقطع واحد' : `${n} مقاطع`);
  const stops = n => (Number(n) === 1 ? 'محطة واحدة' : `${n} محطات`);
  const transfersAr = s => (s === 'direct' ? 'مباشر' : Number(s) === 1 ? 'تحويلة واحدة' : `${s} تحويلات`);
  const BRANCH = { main: 'الرئيسي', green_line: 'الخط الأخضر', blue_line: 'الخط الأزرق', qena_red_sea: 'قنا – البحر الأحمر', cairo_university: 'فرع جامعة القاهرة', rod_el_farag: 'فرع روض الفرج', north_10th_ramadan: 'فرع العاشر من رمضان', south_new_capital: 'فرع العاصمة الإدارية' };
  const LINE_MODES = { Metro: 'مترو', Monorail: 'مونوريل', BRT: 'أتوبيس ترددي', LRT: 'قطار خفيف', ENR: 'سكة حديد', HSR: 'قطار سريع' };
  const line = s => s.replace(/^HSR - High-Speed Rail/, 'القطار السريع').replace(/^(Metro|Monorail|BRT|LRT|ENR|HSR) - /, (m, k) => LINE_MODES[k] + ' - ').replace(/\bLine (\d+)/, 'الخط $1').replace(/East Nile/, 'شرق النيل').replace(/West Nile/, 'غرب النيل')
    .replace(/High-Speed Rail/, 'القطار السريع').replace(/Capital Train/, 'قطار العاصمة').replace(/Main Network/, 'الشبكة الرئيسية').replace(/Ring Road BRT/, 'الطريق الدائري')
    .replace(/\((\w+)\)/, (m, b) => `(${BRANCH[b] || b.replace(/_/g, ' ')})`);
  const tr = s => D[s] ?? translate(s) ?? s;

  // dynamic sentences: [pattern, arabic builder]
  const P = [
    [new RegExp(`^EGP (${NUM})$`), (m, n) => money(n)],
    [new RegExp(`^Pay EGP (${NUM})$`), (m, n) => `ادفع ${money(n)}`],
    [new RegExp(`^Top up EGP (${NUM})$`), (m, n) => `اشحن ${money(n)}`],
    [new RegExp(`^Balance EGP (${NUM}) →$`), (m, n) => `الرصيد ${money(n)} ←`],
    [new RegExp(`^([+−]) EGP (${NUM})$`), (m, s, n) => `${s} ${money(n)}`],
    [/^(\d+) min · (direct|(\d+) transfers?) · (.+) → (.+)$/, (m, min, t, n, a, b) => `${min} دقيقة · ${transfersAr(n ?? t)} · ${a} ← ${b}`],
    [new RegExp(`^(.+) · (\\d+) stops? · EGP (${NUM})$`), (m, t, n, p) => `${t} · ${stops(n)} · ${money(p)}`],
    [/^(\d+) routes? you can book, ranked by the ARRIVE AI for your preferences\. Prices are held for (\d+) minutes\.$/, (m, n, k) => `${n} طرق متاحة للحجز، مرتبة بالذكاء الاصطناعي حسب تفضيلاتك. الأسعار محجوزة ${k} دقايق.`],
    [/^(\d+) routes? you can book \(standard planner\)\. Prices are held for (\d+) minutes\.$/, (m, n, k) => `${n} طرق متاحة للحجز (المخطط العادي). الأسعار محجوزة ${k} دقايق.`],
    [new RegExp(`^Your balance \\(EGP (${NUM})\\) is not enough for this trip\\.$`), (m, n) => `رصيدك (${money(n)}) مش كفاية للرحلة دي.`],
    [new RegExp(`^Done! EGP (${NUM}) added\\. New balance EGP (${NUM})\\.( You can go back to your trip now\\.)?$`), (m, a, b, back) => `تم! اتضاف ${money(a)}. رصيدك دلوقتي ${money(b)}.${back ? ' تقدر ترجع لرحلتك.' : ''}`],
    [new RegExp(`^Getting to the first station by taxi/microbus is about EGP (${NUM}) \\(not included\\)\\.$`), (m, n) => `الوصول لأول محطة بتاكسي أو ميكروباص حوالي ${money(n)} (مش داخل في السعر).`],
    [/^Valid (.+) – (.+)$/, (m, a, b) => `صالحة من ${a} لحد ${b}`],
    [/^Opens (.+)$/, (m, a) => `بتفتح ${a}`],
    [new RegExp(`^EGP (${NUM}) · (\\d+) leg\\(s\\) · held for (\\d+) more min$`), (m, p, n, k) => `${money(p)} · ${legs(n)} · محجوز ${k} دقيقة كمان`],
    [/^⏳ Seats held for (\d+:\d\d)$/, (m, t) => `⏳ مكانك محجوز ${t}`],
    [/^(.+) → (.+): (\d+) stops? on (.+)\.$/, (m, a, b, n, l) => `${a} ← ${b}: ${stops(n)} على ${line(l)}.`],
    [/^(.+) → (.+): needs a transfer, the planner will find the best connection\.$/, (m, a, b) => `${a} ← ${b}: محتاج تحويلة، المخطط هيلاقي أحسن توصيلة.`],
    [/^Buy your (.+) ticket$/, (m, s) => `اشتري تذكرة ${tr(s)}`],
    [/^The QR opens: (.+)$/, (m, u) => `الكود بيفتح: ${u}`],
    [/^Station: (.+)$/, (m, s) => `المحطة: ${s}`],
    [/^From (.+): now choose a destination$/, (m, s) => `من ${s}: اختار وجهتك`],
    [/^Saved "(.+)"$/, (m, s) => `اتحفظ "${s}"`],
    [/^No station matches (.+)$/, (m, s) => `مفيش محطة باسم ${s}`],
    [/^Leg (\d+): (.+?) → (.+?)( · journey completed| · (\d+) leg\(s\) left)?$/, (m, n, a, b, tail, left) => `المقطع ${n}: ${a} ← ${b}${tail ? (left ? ` · فاضل ${legs(left)}` : ' · الرحلة خلصت') : ''}`],
    [/^(\d+) legs? · (QR valid now|on board|opens (.+))$/, (m, n, s, t) => `${legs(n)} · ${s === 'on board' ? 'جوه المواصلة' : s === 'QR valid now' ? 'الكود صالح دلوقتي' : 'بيفتح ' + t}`],
    [/^(\d+) legs?$/, (m, n) => legs(n)],
    [/^Leg (\d+)$/, (m, n) => `المقطع ${n}`],
    [/^Can't reach the server at (.+)\. Make sure the backend is running\.$/, (m, u) => `مش قادرين نوصل للسيرفر (${u}). اتأكد إن الباك اند شغال.`],
    [/^Can't load stations from the server \((.+)\)\.( Make sure the backend is running\.)?$/, (m, u) => `مقدرناش نحمّل المحطات من السيرفر (${u}).`],
    [/^If (.+) has an account, a reset code was sent to it\. \(Development: .+\)$/, (m, e) => `لو ${e === 'this email' ? 'البريد ده' : e} عليه حساب، اتبعتله كود إعادة تعيين. (وقت التطوير: الكود بيظهر في كونسول الباك اند.)`],
    [/^(.+) Your booking is held for a few minutes, try another payment method\.$/, (m, r) => `${tr(r)} حجزك محجوز كام دقيقة، جرّب طريقة دفع تانية.`],
    [/^The fare is taken from your ARRIVE wallet balance\. $/, () => 'السعر بيتخصم من رصيد محفظة ARRIVE. '],
    [/^Request failed \((\d+)\)$/, (m, n) => `الطلب فشل (${n})`],
    [/^(.+) – route map$/, (m, s) => `${tr(s)} – خريطة`],
    [/^(Metro|Monorail|BRT|LRT|ENR|HSR) - (.+)$/, (m) => line(m)],
    [/^Remove (.+)$/, (m, s) => `حذف ${s}`],
    [/^(\d+) stars$/, (m, n) => `${n} نجوم`],
    [/^Resend code \((\d+)s\)$/, (m, n) => `ابعت كود جديد (${n} ث)`],
    [/^Wrong code\. (\d+) attempts left$/, (m, n) => `الكود غلط. فاضل ${n} ${Number(n) === 1 ? 'محاولة' : 'محاولات'}`],
    [/^Digit (\d)$/, (m, n) => `الرقم ${n}`],
    [/^(\d+) more points to your next EGP ([\d.]+)$/, (m, n, e) => `فاضل ${n} نقطة على الـ ${money(e)} الجاية`],
    [/^Rewards earned so far: EGP ([\d.]+)$/, (m, e) => `المكافآت لحد دلوقتي: ${money(e)}`],
    [/^⭐ (\d+) points$/, (m, n) => `⭐ ${n} نقطة`],
    [/^Passengers must be at least (\d+) years old$/, (m, n) => `لازم سن الراكب ${n} سنين على الأقل`],
  ];

  function translate(text) {
    if (!text) return null;
    // right-to-left: "A → B" reads as "A ← B"
    if (!/[A-Za-z]/.test(text)) return text.includes(' →') ? text.replace(/ →/g, ' ←') : null;
    const key = text.trim();
    if (D[key] !== undefined) return text.replace(key, D[key]);
    for (const [re, fn] of P) { const m = key.match(re); if (m) return text.replace(key, fn(...m)); }
    // leftovers: amounts / arrows inside longer text ("🚇 مترو · Helwan → Sadat · EGP 15")
    if (/EGP \d| → /.test(key)) return text.replace(new RegExp(`EGP (${NUM})`, 'g'), (m, n) => money(n)).replace(/ → /g, ' ← ');
    return null;
  }

  // ---------------------------------------------------------------- apply to the page (Arabic only)
  const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];
  const skip = el => !el || el.closest?.('script,style,textarea,[data-no-i18n],.ac-panel,.ac-launcher');
  function translateNode(node) {
    if (node.nodeType === 3) {
      if (skip(node.parentElement)) return;
      const out = translate(node.nodeValue);
      if (out !== null && out !== node.nodeValue) node.nodeValue = out;
      return;
    }
    if (node.nodeType !== 1 || skip(node)) return;
    for (const a of ATTRS) { const v = node.getAttribute(a); if (v) { const out = translate(v); if (out !== null && out !== v) node.setAttribute(a, out); } }
    if (node.tagName === 'INPUT' && (node.type === 'button' || node.type === 'submit') && node.value) { const out = translate(node.value); if (out) node.value = out; }
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    while (walker.nextNode()) {
      const n = walker.currentNode;
      if (n.nodeType === 1) { if (skip(n)) continue; for (const a of ATTRS) { const v = n.getAttribute(a); if (v) { const out = translate(v); if (out !== null && out !== v) n.setAttribute(a, out); } } }
      else translateNode(n);
    }
  }

  // ---------------------------------------------------------------- header toggles
  function toggles() {
    if (document.querySelector('.prefs')) return;
    const wrap = document.createElement('div'); wrap.className = 'prefs'; wrap.dataset.noI18n = '';
    const l = document.createElement('button'); l.type = 'button'; l.className = 'pref-btn';
    l.textContent = lang === 'ar' ? 'EN' : 'ع'; l.title = lang === 'ar' ? 'English' : 'العربية'; l.setAttribute('aria-label', lang === 'ar' ? 'Switch to English' : 'التحويل للعربية');
    l.onclick = () => setLang(lang === 'ar' ? 'en' : 'ar');
    const t = document.createElement('button'); t.type = 'button'; t.className = 'pref-btn';
    const SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
    const MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
    const paint = () => { t.innerHTML = theme === 'dark' ? SUN : MOON; const label = theme === 'dark' ? (lang === 'ar' ? 'الوضع النهاري' : 'Light mode') : (lang === 'ar' ? 'الوضع الليلي' : 'Dark mode'); t.title = label; t.setAttribute('aria-label', label); };
    t.onclick = () => { setTheme(theme === 'dark' ? 'light' : 'dark'); paint(); };
    paint(); wrap.append(l, t);
    const tools = document.querySelector('header .tools'), nav = document.querySelector('header .nav');
    if (tools) tools.prepend(wrap);
    else if (nav) nav.insertBefore(wrap, nav.querySelector(':scope > .cta-group, :scope > .cta') || nav.querySelector('.burger'));
    else { wrap.classList.add('floating'); document.body.append(wrap); }
  }
  function setLang(l) { localStorage.setItem(LANG_KEY, l); location.reload(); }
  function setTheme(t) { theme = t; localStorage.setItem(THEME_KEY, t); root.dataset.theme = t; document.dispatchEvent(new CustomEvent('arrive:theme', { detail: t })); }

  window.ArrivePrefs = {
    lang, get theme() { return theme; }, setLang, setTheme, t: s => (lang === 'ar' ? tr(s) : s),
    locale: lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
  };

  if (lang === 'ar') {
    const font = document.createElement('link'); font.rel = 'stylesheet'; font.href = 'https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700&display=swap';
    document.head.append(font);
  }
  const start = () => {
    toggles();
    if (lang !== 'ar') return;
    document.title = tr(document.title);
    translateNode(document.body);
    new MutationObserver(list => {
      for (const m of list) {
        if (m.type === 'characterData') translateNode(m.target);
        else if (m.type === 'attributes') translateNode(m.target);
        else m.addedNodes.forEach(translateNode);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
