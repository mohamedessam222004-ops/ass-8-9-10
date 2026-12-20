import { GEOCODER_URL } from "../config.js";

// =====================================================================
// البحث عن أي مكان في مصر (حي، مدينة، مول، جامعة، مستشفى، شارع) عن طريق OpenStreetMap (Nominatim).
// شروط Nominatim: طلب واحد في الثانية بالكتير + User-Agent يعرّف التطبيق + كاش للنتايج.
// =====================================================================

const EGYPT = { minLat: 21.5, maxLat: 31.9, minLng: 24.6, maxLng: 37.1 };
const TTL_MS = 24 * 3600 * 1000;
const cache = new Map();
let queue = Promise.resolve();
let last = 0;

// كل الطلبات واحد ورا التاني وبينهم ثانية على الأقل
const throttled = (fn) => {
    const run = queue.then(async () => {
        const wait = Math.max(0, last + 1100 - Date.now());
        if (wait) await new Promise((r) => setTimeout(r, wait));
        last = Date.now();
        return fn();
    });
    queue = run.catch(() => {});
    return run;
};

const inEgypt = (lat, lng) => lat >= EGYPT.minLat && lat <= EGYPT.maxLat && lng >= EGYPT.minLng && lng <= EGYPT.maxLng;

// -> [{ name, fullName, type, lat, lng, area }]  (أقرب 5 نتايج جوه مصر)
export const geocode = async (query, { limit = 5, lang = "ar" } = {}) => {
    const langs = lang === "en" ? "en,ar" : "ar,en";
    const q = String(query ?? "").trim().slice(0, 120);
    if (q.length < 2) return [];
    const key = `${langs}|${q.toLowerCase()}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.results;

    const url = `${GEOCODER_URL}/search?` + new URLSearchParams({
        q, format: "jsonv2", countrycodes: "eg", limit: String(Math.min(limit, 8)), addressdetails: "1", "accept-language": langs
    });
    const rows = await throttled(async () => {
        const res = await fetch(url, {
            headers: { "user-agent": "ARRIVE-Transit-Assistant/1.0", accept: "application/json" },
            signal: AbortSignal.timeout(7000)
        });
        if (!res.ok) throw new Error(`geocoder responded ${res.status}`);
        return res.json();
    });
    const results = (Array.isArray(rows) ? rows : [])
        .map((r) => ({
            name: r.name || String(r.display_name ?? "").split(",")[0],
            fullName: r.display_name,
            type: [r.category, r.type].filter(Boolean).join(":"),
            lat: Number(r.lat),
            lng: Number(r.lon),
            area: r.address?.city || r.address?.town || r.address?.state || r.address?.county || r.address?.suburb || null
        }))
        .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng) && inEgypt(r.lat, r.lng));
    cache.set(key, { at: Date.now(), results });
    if (cache.size > 2000) cache.delete(cache.keys().next().value);
    return results;
};

export const isInEgypt = inEgypt;

// ---------------------------------------------------------------- من الإحداثيات لاسم المكان (reverse geocoding)
// -> { place: "شارع 9", area: "المعادي", city: "القاهرة", label: "شارع 9، المعادي، القاهرة" } أو null
// الكاش على إحداثيات مقرّبة (~50 متر) عشان نفس المكان مايتسألش عنه كل مرة.
const reverseCache = new Map();
export const reverseGeocode = async (lat, lng, lang = "ar") => {
    const langs = lang === "en" ? "en,ar" : "ar,en";
    if (!inEgypt(lat, lng)) return null;
    const key = `${langs}|${lat.toFixed(4)},${lng.toFixed(4)}`;
    const hit = reverseCache.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.result;
    const url = `${GEOCODER_URL}/reverse?` + new URLSearchParams({ lat: String(lat), lon: String(lng), format: "jsonv2", zoom: "17", addressdetails: "1", "accept-language": langs });
    const row = await throttled(async () => {
        const res = await fetch(url, { headers: { "user-agent": "ARRIVE-Transit-Assistant/1.0", accept: "application/json" }, signal: AbortSignal.timeout(7000) });
        if (!res.ok) throw new Error(`geocoder responded ${res.status}`);
        return res.json();
    });
    const a = row?.address ?? {};
    const place = a.road || a.pedestrian || a.amenity || a.building || row?.name || null;
    const area = a.neighbourhood || a.suburb || a.quarter || a.city_district || a.village || null;
    const city = a.city || a.town || a.state || null;
    const parts = [...new Set([place, area, city].filter(Boolean))];
    const result = parts.length ? { place, area, city, label: parts.join(lang === "en" ? ", " : "، ") } : null;
    reverseCache.set(key, { at: Date.now(), result });
    if (reverseCache.size > 2000) reverseCache.delete(reverseCache.keys().next().value);
    return result;
};
