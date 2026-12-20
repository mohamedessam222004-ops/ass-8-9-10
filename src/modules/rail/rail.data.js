// ENR (Egyptian National Railways) timetable, train types, classes and fares used by the train booking page.
//
// SOURCES (press reports of the ENR timetable; ENR's own booking site needs a login, so it was not read):
//   - Cairo <-> Aswan / Luxor / Asyut, all trains with station times: youm7.com, 2 Dec 2026
//   - Cairo -> Aswan fares by type/class: cairo24.com, 30 Nov and 2 Dec 2026
//   - Cairo -> Alexandria times and fares: cairo24.com 1-2 Dec 2026, almalnews.com 1 Nov 2026
//   - Alexandria -> Cairo times: youm7.com, 4 Aug 2026 (the newest list found for that direction)
//   - Talgo trains: gate.ahram.org.eg, 14 Jun 2026
//   - Train TYPE of every train (Russian, Spanish, French, VIP, Premium, Abu El Hol, sleeper, Talgo): each train's own
//     page on egypttrains.com (pages updated Jul-Nov 2026), checked 2 Dec 2026. Times stay from the sources above.
//     Not confirmed there: 904 (no page), 802 and 894 (the page with that number is a different, non-A/C local train).
// Where sources disagreed, the newest was used. Stops are kept only for the 14 stations ARRIVE has in its
// catalog (the trains stop at many more). Update this file when ENR publishes a new timetable.
//
// Stop format: "CODE HH:MM" or "CODE arr/dep". Times are Cairo local time; a time smaller than the previous one
// means the train has passed midnight. `days` (0 = Sunday ... 6 = Saturday) is for trains that do not run daily,
// counted on the day the train leaves its first station.

export const RAIL_SOURCES = [
    { what: "Cairo – Upper Egypt timetable", source: "youm7.com", date: "2026-12-02" },
    { what: "Cairo – Aswan fares", source: "cairo24.com", date: "2026-12-02" },
    { what: "Cairo – Alexandria timetable and fares", source: "cairo24.com / almalnews.com", date: "2026-12-02" },
    { what: "Alexandria – Cairo timetable", source: "youm7.com", date: "2026-08-04" },
];

// station code -> catalog id (transit_station_catalog), distance from Ramses (Cairo) in km, and line side
export const RAIL_STATIONS = {
    CAI: { id: 1131, km: 0, side: "hub", name: "Cairo (Ramses)", nameAr: "القاهرة (رمسيس)" },
    GIZ: { id: 1133, km: 8, side: "south", name: "Giza", nameAr: "الجيزة" },
    BNS: { id: 1144, km: 124, side: "south", name: "Beni Suef", nameAr: "بني سويف" },
    MIN: { id: 1145, km: 247, side: "south", name: "Minya", nameAr: "المنيا" },
    ASY: { id: 1146, km: 375, side: "south", name: "Asyut", nameAr: "أسيوط" },
    SOH: { id: 1147, km: 467, side: "south", name: "Sohag", nameAr: "سوهاج" },
    QEN: { id: 1148, km: 609, side: "south", name: "Qena", nameAr: "قنا" },
    LXR: { id: 1149, km: 671, side: "south", name: "Luxor", nameAr: "الأقصر" },
    ASW: { id: 1150, km: 879, side: "south", name: "Aswan", nameAr: "أسوان" },
    BNH: { id: 1138, km: 47, side: "north", name: "Banha", nameAr: "بنها" },
    TNT: { id: 1137, km: 93, side: "north", name: "Tanta", nameAr: "طنطا" },
    DMN: { id: 1136, km: 160, side: "north", name: "Damanhour", nameAr: "دمنهور" },
    SDG: { id: 1135, km: 205, side: "north", name: "Sidi Gaber", nameAr: "سيدي جابر" },
    ALX: { id: 1134, km: 208, side: "north", name: "Alexandria (Misr Station)", nameAr: "الإسكندرية (محطة مصر)" },
};

// seat classes: layout per coach (seats per row, rows) and how they are named
export const RAIL_CLASSES = {
    first: { name: "First class A/C", nameAr: "الدرجة الأولى المكيفة", layout: [1, 2], rows: 12 },
    second: { name: "Second class A/C", nameAr: "الدرجة الثانية المكيفة", layout: [2, 2], rows: 11 },
    vip: { name: "Premium VIP", nameAr: "بريميوم VIP", layout: [1, 2], rows: 10 },
    lux2: { name: "Second class A/C (Abu El Hol)", nameAr: "ثانية مكيفة (أبو الهول)", layout: [2, 2], rows: 11 },
    third_ac: { name: "Third class A/C", nameAr: "الدرجة الثالثة المكيفة", layout: [2, 2], rows: 16 },
    third: { name: "Third class (ventilated)", nameAr: "الدرجة الثالثة (تهوية)", layout: [2, 3], rows: 16 },
    sleeper: { name: "Sleeper (2-berth cabin)", nameAr: "عربة نوم (كابينة سريرين)", layout: [2], rows: 10, berths: true },
};

// fare anchors (EGP per passenger) for the two published routes: Cairo–Alexandria (208 km) and Cairo–Aswan (879 km).
// Any other trip is priced on the straight line between the two anchors by distance (a fixed part + a per-km part),
// so the published prices come out exactly for those two trips.
export const RAIL_FARES = {
    talgo: { first: [500, 1000], second: [300, 750] },
    vip: { first: [220, 490], second: [170, 320] },
    spanish: { first: [220, 490], second: [170, 320] },
    french: { first: [220, 490], second: [170, 320] },
    vip_premium: { vip: [300, 700], first: [220, 490], second: [170, 320] },
    lux2: { lux2: [200, 550] },
    ac3: { third_ac: [90, 250] },
    russian_ac: { third_ac: [90, 250] },
    russian: { third: [65, 150] },
    tahya: { third_ac: [90, 250] },
    vent: { third: [65, 150] },
    // ESTIMATE: no sleeper price was published in the sources above
    sleeper: { sleeper: [null, 1800] },
    sleeper_lux: { sleeper: [null, 1800], lux2: [200, 550] },
    sleeper_premium: { sleeper: [null, 1800], vip: [300, 700] },
};
export const ESTIMATED_FARES = new Set(["sleeper"]);
export const ANCHOR_KM = [208, 879];

// train type -> label and the coaches it runs with ([class, number of coaches])
export const RAIL_TYPES = {
    talgo: { name: "Talgo", nameAr: "تالجو", coaches: [["first", 2], ["second", 4]] },
    vip: { name: "VIP", nameAr: "VIP", coaches: [["first", 2], ["second", 4]] },
    vip_premium: { name: "VIP + Premium", nameAr: "VIP + بريميوم", coaches: [["vip", 2], ["first", 2], ["second", 3]] },
    spanish: { name: "Spanish A/C", nameAr: "مكيف إسباني", coaches: [["first", 2], ["second", 4]] },
    french: { name: "French A/C", nameAr: "مكيف فرنساوي", coaches: [["first", 2], ["second", 4]] },
    lux2: { name: "Abu El Hol", nameAr: "أبو الهول", coaches: [["lux2", 5]] },
    // ac3 and vent: no train uses them now (all turned out to be Russian); kept so older bookings still show a name
    ac3: { name: "Third class A/C", nameAr: "ثالثة مكيفة", coaches: [["third_ac", 6]] },
    russian_ac: { name: "Russian A/C", nameAr: "روسي مكيف", coaches: [["third_ac", 6]] },
    russian: { name: "Russian (ventilated)", nameAr: "روسي تهوية", coaches: [["third", 6]] },
    tahya: { name: "Tahya Misr", nameAr: "تحيا مصر", coaches: [["third_ac", 6]] },
    vent: { name: "Dynamic ventilation", nameAr: "تهوية ديناميكية", coaches: [["third", 6]] },
    sleeper: { name: "Sleeper", nameAr: "نوم", coaches: [["sleeper", 6]] },
    sleeper_lux: { name: "Sleeper + Abu El Hol", nameAr: "نوم + أبو الهول", coaches: [["sleeper", 4], ["lux2", 2]] },
    sleeper_premium: { name: "Sleeper + Premium", nameAr: "نوم + بريميوم", coaches: [["sleeper", 4], ["vip", 2]] },
};

// [number, type, stops, options]
const T = [
    // ---------------- Cairo -> Upper Egypt (youm7, 2 Dec 2026)
    [980, "vip", "CAI 08:00, GIZ 08:30, BNS 09:23, MIN 11:00, ASY 13:10/13:25, SOH 15:10, QEN 17:40, LXR 18:55, ASW 22:25"],
    [982, "vip", "CAI 12:00, GIZ 12:30, BNS 13:54, MIN 15:30, ASY 17:15/17:25, SOH 19:15, QEN 22:00, LXR 23:10, ASW 02:25"],
    [2010, "vip_premium", "CAI 10:00, GIZ 10:25, MIN 13:15, ASY 14:55/15:05, SOH 16:25, QEN 18:25, LXR 19:30, ASW 22:55"],
    [1092, "sleeper_premium", "CAI 22:40, GIZ 23:10, ASY 03:20/03:45, SOH 05:10, QEN 07:10, LXR 08:05, ASW 10:55", { days: [0, 2, 5] }],
    [996, "vip_premium", "CAI 22:00, GIZ 22:30, BNS 23:48, MIN 01:30, ASY 03:10/03:30, SOH 05:00, QEN 07:15, LXR 08:15, ASW 11:30"],
    [2008, "vip", "ALX 20:00, CAI 23:00, GIZ 23:30, ASY 03:40/03:55, SOH 05:20, QEN 07:35, LXR 08:40, ASW 11:45"],
    [976, "vip", "CAI 20:00, GIZ 20:30, BNS 21:48, MIN 23:30, ASY 01:25, SOH 03:05, QEN 05:25, LXR 06:15"],
    [936, "vip", "TNT 05:40, CAI 07:15, MIN 11:00"],
    [2030, "talgo", "CAI 19:00, GIZ 19:25, MIN 22:05, ASY 23:45/23:55, SOH 01:10, QEN 02:55, LXR 03:50, ASW 06:40"],
    [2006, "lux2", "CAI 17:15, GIZ 17:45, MIN 20:35, ASY 22:15/22:25, SOH 23:55, QEN 02:05, LXR 03:05, ASW 06:00"],
    [2014, "lux2", "CAI 21:00, GIZ 21:25, MIN 00:20, ASY 02:00/02:15, SOH 03:45, QEN 05:45, LXR 06:40, ASW 09:40"],
    [930, "lux2", "CAI 06:30, GIZ 07:00, BNS 08:19, ASY 11:35"],
    [926, "lux2", "ALX 04:45, CAI 07:25, GIZ 07:55, ASY 12:15"],
    [1902, "spanish", "ALX 20:10, CAI 00:20, GIZ 00:50, ASY 05:00/05:15, SOH 07:00, QEN 09:20, LXR 10:20, ASW 13:20"],
    [88, "spanish", "CAI 21:25, GIZ 21:55, BNS 23:16, MIN 01:00, ASY 02:50/03:00, SOH 04:30, QEN 07:25, LXR 08:50, ASW 12:10"],
    [934, "spanish", "ALX 22:15, CAI 01:15, GIZ 01:40, BNS 02:59, MIN 04:35, ASY 06:15/06:30, SOH 08:05, QEN 10:15, LXR 11:00"],
    [986, "spanish", "CAI 14:00, GIZ 14:30, BNS 15:47, MIN 17:30, ASY 19:25/19:35, SOH 21:10, QEN 23:45, LXR 00:45"],
    [998, "french", "CAI 13:00, GIZ 13:30, BNS 14:55, MIN 16:40, ASY 18:35/18:45, SOH 20:15"],
    [992, "french", "CAI 15:00, GIZ 15:35, MIN 18:35, ASY 20:25/20:35, SOH 22:00"],
    [990, "french", "CAI 16:00, GIZ 16:30, BNS 18:00, MIN 20:05, ASY 22:25/22:35, SOH 00:25"],
    [1086, "sleeper", "CAI 19:20, GIZ 20:00, MIN 22:25, ASY 00:55, SOH 02:20, QEN 04:35, LXR 05:35, ASW 08:35"],
    [86, "sleeper", "CAI 19:55, GIZ 20:15, ASY 01:05, SOH 02:40, QEN 04:55, LXR 06:10, ASW 09:25"],
    [82, "sleeper", "GIZ 21:40, ASY 02:20/02:30, SOH 04:05, QEN 06:40, LXR 07:45, ASW 11:05"],
    [1088, "sleeper_lux", "ALX 19:20, CAI 22:20, GIZ 22:50, ASY 03:30/04:05, SOH 05:50, QEN 07:55, LXR 09:00, ASW 12:00", { days: [3, 6] }],
    [3008, "russian_ac", "ALX 05:45, CAI 08:30/08:40, GIZ 09:05, BNS 10:28, MIN 12:15, ASY 14:10/14:25, SOH 16:00, QEN 18:10, LXR 19:10, ASW 22:35"],
    [1004, "russian_ac", "CAI 09:30, GIZ 10:00, BNS 11:17, MIN 12:55, ASY 14:40/14:50, SOH 16:45, QEN 18:50, LXR 19:50, ASW 23:10"],
    [2012, "russian_ac", "CAI 17:30, GIZ 17:55, BNS 19:14, MIN 20:55, ASY 22:35/22:45, SOH 00:20, QEN 02:25, LXR 03:25, ASW 06:20"],
    [988, "russian_ac", "CAI 19:10, GIZ 19:35, BNS 20:54, MIN 22:25, ASY 00:05/00:15, SOH 01:40, QEN 03:50, LXR 04:50, ASW 07:50"],
    [1012, "russian_ac", "CAI 20:20, GIZ 20:45, BNS 22:10, MIN 00:10, ASY 02:30/02:40, SOH 04:20, QEN 06:50, LXR 07:55, ASW 11:15"],
    [1010, "russian_ac", "CAI 00:05, GIZ 00:30, BNS 01:49, MIN 03:35, ASY 05:30/05:40, SOH 07:15, QEN 10:00, LXR 11:05, ASW 14:20"],
    [3006, "russian_ac", "ALX 21:45, CAI 00:50, GIZ 01:15, BNS 02:32, MIN 04:10, ASY 05:00/06:15, SOH 07:35, QEN 09:35, LXR 10:35, ASW 13:30"],
    [160, "russian_ac", "CAI 12:15, GIZ 12:45, BNS 14:12, MIN 16:20, ASY 18:50, SOH 20:40, QEN 23:12, LXR 00:10"],
    [978, "russian_ac", "CAI 06:45, GIZ 07:15, BNS 08:37, MIN 10:50, ASY 12:55"],
    [186, "russian_ac", "CAI 13:30, GIZ 14:00, BNS 15:58, MIN 17:50, ASY 19:00, SOH 21:40"],
    [872, "russian_ac", "CAI 17:45, GIZ 18:15, BNS 19:37, MIN 21:30, ASY 23:55"],
    [80, "russian", "CAI 09:00, GIZ 09:25, BNS 11:45, MIN 14:00, ASY 16:25/16:30, SOH 18:20, QEN 21:10, LXR 22:20, ASW 02:05"],
    [164, "russian", "ALX 12:00, CAI 15:30, GIZ 16:00, BNS 17:32, MIN 19:15, ASY 21:05/21:15, SOH 23:05, QEN 01:20, LXR 04:00, ASW 07:40"],
    [188, "russian", "CAI 18:00, GIZ 18:25, BNS 20:03, MIN 21:55, ASY 00:40, SOH 02:50, QEN 05:35, LXR 06:55, ASW 10:25"],
    [1014, "russian", "CAI 18:50, GIZ 19:15, BNS 20:29, MIN 22:32, ASY 00:15/00:30, SOH 01:50, QEN 04:13, LXR 05:15, ASW 08:35"],
    [90, "russian", "CAI 22:10, GIZ 22:35, BNS 00:03, MIN 01:50, ASY 04:00/04:10, SOH 05:55, QEN 08:38, LXR 09:45, ASW 13:30"],
    [1008, "russian", "ALX 19:50, CAI 23:15, GIZ 23:40, BNS 00:59, MIN 02:35, ASY 04:25/04:35, SOH 06:10, QEN 08:20, LXR 09:20, ASW 12:30"],
    [158, "russian", "CAI 10:35, GIZ 11:00, BNS 12:32, MIN 14:35, ASY 16:50/17:00, SOH 18:55, QEN 21:30, LXR 22:25"],
    [974, "russian", "CAI 05:20, GIZ 05:45, BNS 07:00, MIN 10:10, ASY 12:30/12:40, SOH 14:25, QEN 17:00, LXR 17:55"],
    [1006, "russian", "CAI 06:00, GIZ 06:25, BNS 07:48, MIN 09:25, ASY 11:20/11:35, SOH 13:15"],
    [162, "russian", "CAI 14:15, GIZ 14:45, BNS 16:42, MIN 18:55, ASY 21:35"],
    [972, "russian", "CAI 16:20, GIZ 16:45, BNS 18:33, MIN 21:05, ASY 23:25"],

    // ---------------- Upper Egypt -> Cairo (youm7, 2 Dec 2026)
    [2031, "talgo", "ASW 19:00, LXR 22:00, SOH 00:45, ASY 02:10, GIZ 06:40, CAI 07:05"],
    [2009, "vip", "ASW 18:10, LXR 21:20, ASY 02:00, GIZ 06:15, CAI 06:40"],
    [2011, "vip_premium", "ASW 05:15, LXR 08:40, QEN 09:30, SOH 11:35, ASY 13:00, GIZ 17:40, CAI 18:05"],
    [981, "vip", "ASW 05:20, LXR 09:10, QEN 10:15, SOH 12:00, ASY 14:35, MIN 16:25, BNS 17:54, GIZ 19:15, CAI 19:40"],
    [983, "vip", "ASW 07:30, LXR 10:55, SOH 14:40, ASY 16:30, MIN 18:25, BNS 19:49, GIZ 21:20, CAI 21:45"],
    [997, "vip_premium", "ASW 20:45, LXR 00:05, SOH 03:10, ASY 04:40, MIN 06:30, GIZ 09:30, CAI 09:55"],
    [935, "vip", "LXR 12:40, SOH 15:45, ASY 17:15, MIN 19:00, BNS 20:23, GIZ 21:45, CAI 22:10/22:30, ALX 01:05"],
    [937, "vip", "MIN 14:00, BNS 15:35, CAI 17:35"],
    [2007, "lux2", "ASW 15:15, LXR 18:30, SOH 21:50, ASY 23:20, MIN 01:05, GIZ 03:45, CAI 04:10/04:35, ALX 07:20"],
    [2015, "lux2", "ASW 16:00, LXR 19:10, SOH 22:35, ASY 23:30, MIN 01:20, BNS 03:19, GIZ 04:40, CAI 05:05"],
    [929, "lux2", "LXR 14:00, ASY 16:50, MIN 18:45, BNS 20:08, GIZ 21:30, CAI 21:55"],
    [89, "spanish", "ASW 21:05, LXR 00:35, SOH 04:15, ASY 05:45, MIN 07:40, BNS 09:12, GIZ 10:40, CAI 11:05/11:15, TNT 12:25, SDG 13:48, ALX 13:55"],
    [989, "spanish", "ASW 23:00, LXR 02:15, ASY 06:40, MIN 08:25, GIZ 11:15, CAI 11:40"],
    [987, "spanish", "LXR 04:50, QEN 06:00, SOH 08:40, ASY 10:20, MIN 12:20, BNS 13:53, GIZ 15:15, CAI 15:40"],
    [977, "spanish", "LXR 19:25, QEN 20:20, SOH 22:51, ASY 00:10, MIN 01:55, BNS 03:32, GIZ 04:40, CAI 05:00"],
    [971, "french", "SOH 05:20, ASY 07:00, MIN 09:25, BNS 11:20, GIZ 13:15, CAI 13:40"],
    [999, "french", "SOH 22:15, ASY 23:45, MIN 01:45, BNS 03:32, GIZ 05:00, CAI 05:25"],
    [87, "sleeper", "ASW 17:15, LXR 20:35, ASY 01:15, GIZ 06:05, CAI 06:25"],
    [1087, "sleeper", "ASW 20:15, LXR 23:15, ASY 03:55, BNS 08:00, GIZ 09:10, CAI 09:40"],
    [1089, "sleeper_lux", "ASW 19:40, LXR 22:45, ASY 03:15, GIZ 08:10, CAI 08:35/08:40, TNT 10:16, DMN 11:15, SDG 12:03, ALX 12:10", { days: [0, 4] }],
    [1009, "russian_ac", "ASW 19:20, LXR 22:35, ASY 02:55, MIN 04:55, GIZ 07:45, CAI 08:10"],
    [1007, "russian", "SOH 19:35, ASY 21:10, MIN 23:20, BNS 00:48, GIZ 02:10, CAI 02:35"],
    [1011, "russian_ac", "ASW 23:20, LXR 02:30, SOH 05:45, ASY 07:25, MIN 09:55, BNS 11:34, GIZ 12:55, CAI 13:20"],
    [1903, "russian_ac", "ASW 17:00, LXR 20:10, ASY 01:05, MIN 03:00, BNS 04:30, GIZ 05:30, CAI 05:50"],
    [3025, "russian_ac", "ASW 04:10, LXR 07:20, SOH 10:25, ASY 11:45, MIN 13:35, GIZ 16:20, CAI 16:45"],
    [81, "russian_ac", "ASW 04:30, LXR 08:15, QEN 09:45, SOH 12:30, ASY 14:20, MIN 17:35, BNS 19:40, GIZ 22:00, CAI 22:25"],
    [3007, "russian_ac", "ASW 10:00, LXR 13:05, SOH 16:00, ASY 17:25, MIN 19:20, BNS 20:48, GIZ 22:10, CAI 22:35/23:00, ALX 01:40"],
    [185, "russian_ac", "ASW 00:10, LXR 03:55, QEN 05:00, SOH 07:45, ASY 09:30, MIN 12:20, BNS 14:15, GIZ 16:50, CAI 17:15"],
    [159, "russian_ac", "LXR 06:00, QEN 07:05, SOH 09:45, ASY 11:30, MIN 14:15, BNS 16:35, GIZ 18:35, CAI 19:00"],
    [891, "russian_ac", "SOH 11:00, ASY 12:25, MIN 14:35, BNS 15:58, GIZ 17:20, CAI 17:45"],
    [91, "russian", "ASW 23:30, LXR 03:15, SOH 06:55, ASY 08:45, MIN 11:00, BNS 12:47, GIZ 14:30, CAI 15:00"],
    [163, "russian", "ASW 12:30, LXR 16:25, QEN 17:30, SOH 20:10, ASY 21:55, MIN 23:45, BNS 01:43, GIZ 03:20, CAI 03:45/04:00, ALX 07:50"],
    [1013, "russian", "ASW 13:30, LXR 17:10, SOH 20:30, ASY 22:30, BNS 02:08, GIZ 03:35, CAI 04:00"],
    [1015, "russian", "ASW 17:30, LXR 20:55, ASY 01:45, MIN 04:10, BNS 06:04, GIZ 07:35, CAI 08:00/08:25, BNH 09:10, TNT 09:50, DMN 10:50, SDG 11:33, ALX 11:40"],
    [157, "russian", "LXR 07:30, QEN 08:35, SOH 11:15, ASY 13:10, MIN 15:40, BNS 17:27, GIZ 19:00, CAI 19:25/19:40, ALX 22:50"],
    [975, "russian", "LXR 08:00, QEN 09:00, SOH 12:00, ASY 13:50, MIN 16:45, BNS 18:53, GIZ 20:50, CAI 21:15"],

    // ---------------- Cairo -> Alexandria (cairo24 2 Dec 2026, almalnews 1 Nov 2026)
    [2025, "talgo", "CAI 08:00, SDG 10:23, ALX 10:30"],
    [2023, "talgo", "CAI 14:00, ALX 16:30"],
    [2027, "talgo", "CAI 19:00, ALX 21:30"],
    [903, "spanish", "CAI 06:00, BNH 06:44, TNT 07:34, DMN 08:37, SDG 09:23, ALX 09:30"],
    [901, "vip", "CAI 08:10, BNH 08:52, TNT 09:30, DMN 10:21, SDG 11:08, ALX 11:15"],
    [905, "vip_premium", "CAI 09:00, SDG 11:13, ALX 11:20"],
    [911, "vip", "CAI 10:00, BNH 10:42, TNT 11:20, DMN 12:13, SDG 12:58, ALX 13:05"],
    [913, "spanish", "CAI 12:00, TNT 13:09, DMN 13:56, SDG 14:38, ALX 14:45"],
    [919, "spanish", "CAI 14:25, BNH 15:07, TNT 16:10, DMN 17:11, SDG 17:58, ALX 18:05"],
    [917, "vip", "CAI 15:00, ALX 17:30"],
    [915, "french", "CAI 15:10, BNH 15:52, TNT 16:31, DMN 17:22, SDG 18:08, ALX 18:15"],
    [923, "spanish", "CAI 16:00, BNH 16:42, TNT 17:30, DMN 18:32, SDG 19:18, ALX 19:25"],
    [921, "spanish", "CAI 18:00, ALX 20:35"],
    [931, "vip", "CAI 20:15, ALX 23:35"],
    [927, "lux2", "CAI 21:10, ALX 23:50"],
    [1131, "russian_ac", "CAI 07:00, BNH 07:38, TNT 08:10, DMN 09:03, SDG 09:48, ALX 09:55"],
    [1109, "russian_ac", "CAI 08:35, BNH 09:16, TNT 10:16, DMN 11:15, SDG 12:03, ALX 12:10"],
    [3023, "russian_ac", "CAI 17:00, ALX 19:55"],
    [3009, "russian_ac", "CAI 19:10, ALX 21:55"],
    [17, "russian_ac", "CAI 21:20, ALX 00:25"],
    [119, "russian", "CAI 05:00, BNH 05:44, TNT 06:34, DMN 07:37, SDG 08:23, ALX 08:30"],
    [7, "russian", "CAI 06:20, BNH 07:20, TNT 08:05, DMN 09:15, SDG 10:08, ALX 10:15"],
    [1211, "russian", "CAI 10:10, BNH 10:56, TNT 11:37, DMN 12:43, SDG 13:28, ALX 13:35"],
    [15, "russian", "CAI 12:15, BNH 13:02, TNT 13:50, DMN 14:56, SDG 15:52, ALX 16:00"],
    [21, "russian", "CAI 15:25, BNH 16:21, TNT 17:10, DMN 18:15, SDG 19:08, ALX 19:15"],
    [23, "russian", "CAI 16:30, BNH 17:26, TNT 18:30, DMN 19:35, SDG 20:43, ALX 20:50"],
    [31, "russian", "CAI 20:30, BNH 21:15, TNT 22:04, DMN 23:13, SDG 00:08, ALX 00:15"],
    [29, "russian", "CAI 21:30, ALX 01:35"],

    // ---------------- Alexandria -> Cairo (youm7, 4 Aug 2026)
    [2022, "talgo", "ALX 07:00, CAI 09:35"],
    [2024, "talgo", "ALX 14:00, CAI 16:30"],
    [2026, "talgo", "ALX 18:50, CAI 21:20"],
    [906, "vip", "ALX 07:15, CAI 09:45"],
    [914, "vip", "ALX 13:00, CAI 16:20"],
    [904, "spanish", "ALX 08:00, CAI 10:30"],
    [912, "spanish", "ALX 11:00, CAI 13:55"],
    [916, "vip_premium", "ALX 14:00, CAI 16:35"],
    [928, "spanish", "ALX 18:00, CAI 20:50"],
    [900, "french", "ALX 08:15, CAI 11:20"],
    [922, "vip", "ALX 15:30, CAI 18:30"],
    [584, "russian_ac", "ALX 05:15, CAI 08:30"],
    [3024, "russian_ac", "ALX 09:15, CAI 12:10"],
    [572, "russian_ac", "ALX 16:10, CAI 19:20"],
    [802, "tahya", "ALX 07:45, CAI 11:45"],
    [894, "tahya", "ALX 17:00, CAI 21:00"],
    [8, "russian", "ALX 05:10, CAI 09:15"],
    [1212, "russian", "ALX 09:25, CAI 12:45"],
    [128, "russian", "ALX 20:45, CAI 23:55"],
];

const toMin = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };

// stops -> [{ code, arr, dep }] in minutes from midnight of the day the train leaves its first station
const parseStops = (text) => {
    let last = -1, day = 0;
    const at = (hhmm) => {
        let t = toMin(hhmm) + day * 1440;
        while (t < last) { day += 1; t += 1440; }
        last = t;
        return t;
    };
    return text.split(",").map((s) => {
        const [code, times] = s.trim().split(/\s+/);
        if (!RAIL_STATIONS[code]) throw new Error(`rail.data: unknown station ${code}`);
        const [a, d] = times.split("/");
        const arr = at(a);
        return { code, arr, dep: d ? at(d) : arr };
    });
};

// ESTIMATED STOPS: for many Alexandria <-> Cairo trains the sources give only the two end stations. Every train
// to/from Alexandria (Misr Station) passes Sidi Gaber 7 minutes out, and a train that takes more than 2h40 between
// the two cities stops on the way (Damanhour, Tanta, Banha). Their times are spread like train 903's published
// times (Cairo 06:00, Banha +44, Tanta +94, Damanhour +157, Sidi Gaber +203, Alexandria +210) and marked est: true,
// so the page says they are estimates. Remove this when ENR publishes the stops of these trains.
const NORTH_PROFILE = [["BNH", 44], ["TNT", 94], ["DMN", 157], ["SDG", 203]]; // minutes after Cairo, of 210
const EXPRESS_MAX_MIN = 160;
const fillNorthStops = (stops) => {
    const a = stops.findIndex((s) => s.code === "ALX"), c = stops.findIndex((s) => s.code === "CAI");
    if (a < 0 || c < 0 || Math.abs(a - c) !== 1) return stops; // already has its stops between the two cities
    const toCairo = a < c;
    const start = toCairo ? stops[a].dep : stops[c].dep, end = toCairo ? stops[c].arr : stops[a].arr;
    const total = end - start;
    const round5 = (m) => Math.round(m / 5) * 5;
    let added = (total <= EXPRESS_MAX_MIN ? NORTH_PROFILE.filter(([code]) => code === "SDG") : NORTH_PROFILE).map(([code, afterCairo]) => {
        if (code === "SDG") return { code, at: toCairo ? start + 7 : end - 7 };
        const share = afterCairo / 210;
        return { code, at: toCairo ? start + round5((1 - share) * total) : start + round5(share * total) };
    });
    added = added.sort((x, y) => x.at - y.at).map(({ code, at }) => ({ code, arr: at, dep: at, est: true }));
    const i = Math.min(a, c);
    return [...stops.slice(0, i + 1), ...added, ...stops.slice(i + 1)];
};

export const RAIL_TRAINS = T.map(([number, type, stops, opts = {}]) => {
    if (!RAIL_TYPES[type]) throw new Error(`rail.data: unknown type ${type} (train ${number})`);
    return { number: String(number), type, stops: fillNorthStops(parseStops(stops)), days: opts.days ?? null, extra: opts.extra ?? null };
});
