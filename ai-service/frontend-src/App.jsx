import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, Marker, Polyline, CircleMarker, Tooltip, useMapEvents, useMap } from "react-leaflet";
import L from "leaflet";

// Coarse outline of Egypt for the "is this point inside Egypt?" check (NOT an official border dataset).
// Coordinates are [latitude, longitude]. The Gulf of Suez / Red Sea are cut with straight lines.
const EGYPT_OUTLINE = [
  [31.57,25.15],[31.35,27.2],[31.2,29.9],[31.5,31.8],[31.27,32.3],[31.22,34.27],
  [29.5,34.95],[27.7,34.45],[28.35,33.3],[27.26,34.05],[26.1,34.5],[25.07,35.1],
  [23.9,35.9],[22.0,36.9],[22.0,25.0],[31.57,25.15]
];

function pointInPolygon(point, polygon) {
  const [lat, lon] = point;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [yi, xi] = polygon[i];
    const [yj, xj] = polygon[j];
    const intersects = ((xi > lon) !== (xj > lon)) &&
      (lat < ((yj - yi) * (lon - xi)) / ((xj - xi) || 1e-12) + yi);
    if (intersects) inside = !inside;
  }
  return inside;
}

const markerIcon = (color) => L.divIcon({
  className: "custom-marker",
  html: `<span style="background:${color}"></span>`,
  iconSize: [22,22],
  iconAnchor: [11,11]
});
const sourceIcon = markerIcon("#16a36a");
const destinationIcon = markerIcon("#e34d59");

function MapClickHandler({ onPick, enabled }) {
  useMapEvents({
    click(e) {
      if (enabled) onPick([e.latlng.lat, e.latlng.lng]);
    }
  });
  return null;
}
// Moves the map only when `target` changes (the old version re-centred the map on every re-render).
function MapFocus({ target }) {
  const map = useMap();
  useEffect(() => { if (target) map.setView(target, 13); }, [target, map]);
  return null;
}
function FitRoute({ points }) {
  const map = useMap();
  useEffect(() => { if (points.length > 1) map.fitBounds(points, { padding: [40, 40] }); }, [points, map]);
  return null;
}

const MODE_COLOR = { metro: "#e53935", monorail: "#8e24aa", lrt: "#fb8c00", brt: "#1e88e5", hsr: "#00897b", enr: "#6d4c41" };

// Turns one route into drawable pieces. `dashed` pieces are walking / taxi / interchange links.
function routeGeometry(route, source, destination) {
  const pieces = [];
  (route.legs || []).forEach((leg, i) => {
    const station = leg.station_lat != null ? [leg.station_lat, leg.station_lon] : null;
    if (leg.path) pieces.push({ pts: leg.path, color: MODE_COLOR[leg.mode] || "#555", dashed: leg.kind === "transfer", label: leg.route || leg.mode });
    else if (station && i === 0 && source) pieces.push({ pts: [source, station], color: "#6b7b86", dashed: true, label: leg.mode });
    else if (station && destination) pieces.push({ pts: [station, destination], color: "#6b7b86", dashed: true, label: leg.mode });
  });
  return pieces;
}

function prettyMode(mode) {
  return ({ metro: "Metro", monorail: "Monorail", bus: "Bus", brt: "BRT", lrt: "LRT", enr: "Train", en: "Train", hsr: "High-speed rail", transfer: "Interchange", walk: "Walk", walking: "Walk", road: "Taxi / microbus (estimate)", taxi: "Taxi" })[mode] || mode;
}

export default function App() {
  const [source, setSource] = useState(null);
  const [destination, setDestination] = useState(null);
  const [pickMode, setPickMode] = useState("destination");
  const [sourceLabel, setSourceLabel] = useState("اضغط «موقعي» أو اختار من الخريطة");
  const [destinationLabel, setDestinationLabel] = useState("");
  const [departure, setDeparture] = useState(() => {
    const d = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
    return d.toISOString().slice(0,16);
  });
  // User selects one route priority. Convert it to one-hot weights for the existing API.
  const [priority, setPriority] = useState("time");
  const weights = useMemo(() => ({
    time_weight: priority === "time" ? 1 : 0,
    cost_weight: priority === "cost" ? 1 : 0,
    transfer_weight: priority === "transfers" ? 1 : 0,
    distance_weight: 0,
  }), [priority]);
  const [routes, setRoutes] = useState([]);
  const [warnings, setWarnings] = useState([]);
  const [assumptions, setAssumptions] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mapCenter = [26.8, 30.8];
  const [focus, setFocus] = useState(null);
  const [selected, setSelected] = useState(0);
  const [sourceSearch, setSourceSearch] = useState("");
  const [destinationSearch, setDestinationSearch] = useState("");
  const [sourceResults, setSourceResults] = useState([]);
  const [destinationResults, setDestinationResults] = useState([]);
  const [searchingSource, setSearchingSource] = useState(false);
  const [searchingDestination, setSearchingDestination] = useState(false);
  const [tracking, setTracking] = useState(false);
  const watchIdRef = useRef(null);
  const lastAutoRefreshRef = useRef(0);
  const lastAutoPointRef = useRef(null);
  const latestStateRef = useRef({ source, destination, departure, weights, routes, tracking });
  const requestInFlightRef = useRef(false);

  useEffect(() => {
    latestStateRef.current = { source, destination, departure, weights, routes, tracking };
  }, [source, destination, departure, weights, routes, tracking]);

  function distanceMeters(a, b) {
    if (!a || !b) return Infinity;
    const toRad = v => v * Math.PI / 180;
    const dLat = toRad(b[0] - a[0]), dLon = toRad(b[1] - a[1]);
    const lat1 = toRad(a[0]), lat2 = toRad(b[0]);
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
    return 6371000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  }

  async function requestRoutes(originPoint, destinationPoint, depart, pref, automatic = false) {
    if (!originPoint || !destinationPoint || requestInFlightRef.current) return;
    requestInFlightRef.current = true;
    if (!automatic) setBusy(true);
    try {
      const body = {
        origin: { lat: originPoint[0], lon: originPoint[1] },
        destination: { lat: destinationPoint[0], lon: destinationPoint[1] },
        departure_time: depart.length === 16 ? `${depart}:00` : depart,
        preferences: pref
      };
      const response = await fetch("/api/recommend", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail = data.detail || data.message || `HTTP ${response.status}`;
        const text = typeof detail === "string" ? detail
          : Array.isArray(detail) ? detail.map(d => d.msg || JSON.stringify(d)).join("، ")
          : detail.message ? `${detail.message}${detail.matches ? ` (${detail.matches.join(", ")})` : ""}` : JSON.stringify(detail);
        throw new Error(text);
      }
      setRoutes(data.routes || []);
      setWarnings(data.warnings || []);
      setAssumptions(data.assumptions || null);
      if (!data.routes?.length && !automatic) setError("الخدمة استقبلت الطلب لكن لم تجد مسارات. جرّب نقطة أقرب لمحطات النقل.");
      else if (automatic) setError("");
    } catch (e) {
      if (!automatic) setError(`تعذر جلب المسارات: ${e.message}. تأكد أن AI Service تعمل على localhost:8000.`);
    } finally {
      requestInFlightRef.current = false;
      if (!automatic) setBusy(false);
    }
  }

  function stopTracking() {
    if (watchIdRef.current != null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setTracking(false);
  }

  useEffect(() => () => {
    if (watchIdRef.current != null && navigator.geolocation) navigator.geolocation.clearWatch(watchIdRef.current);
  }, []);

  useEffect(() => {
    if (!tracking) return;
    const timer = setInterval(() => {
      const s = latestStateRef.current;
      if (s.source && s.destination && s.routes.length) requestRoutes(s.source, s.destination, s.departure, s.weights, true);
    }, 60000);
    return () => clearInterval(timer);
  }, [tracking]);


  const formatCoord = (p) => p ? `${p[0].toFixed(5)}, ${p[1].toFixed(5)}` : "Not selected";

  function pickPoint(point) {
    if (!pointInPolygon(point, EGYPT_OUTLINE)) {
      setError("اختار نقطة داخل حدود مصر من فضلك.");
      return;
    }
    setError("");
    if (pickMode === "source") {
      setSource(point);
      setSourceLabel("Selected on map");
    } else {
      setDestination(point);
      setDestinationLabel("Selected on map");
    }
  }

  function useMyLocation() {
    if (tracking) { stopTracking(); return; }
    setError("");
    if (!navigator.geolocation) { setError("المتصفح لا يدعم تحديد الموقع."); return; }
    const handlePosition = ({ coords }) => {
      const p = [coords.latitude, coords.longitude];
      if (!pointInPolygon(p, EGYPT_OUTLINE)) {
        setError("موقعك الحالي يبدو خارج حدود مصر. اختار نقطة البداية يدويًا على الخريطة.");
        stopTracking();
        return;
      }
      const previous = lastAutoPointRef.current;
      setSource(p);
      setSourceLabel("GPS location (live)");
      if (!previous || distanceMeters(previous, p) > 150) setFocus(p);
      const movedEnough = !previous || distanceMeters(previous, p) >= 150;
      const timeReady = Date.now() - lastAutoRefreshRef.current >= 20000;
      lastAutoPointRef.current = p;
      if (movedEnough && timeReady) {
        lastAutoRefreshRef.current = Date.now();
        const s = latestStateRef.current;
        if (s.destination && s.routes.length) requestRoutes(p, s.destination, s.departure, s.weights, true);
      }
    };
    setTracking(true);
    setSourceLabel("جاري تحديد موقعك...");
    watchIdRef.current = navigator.geolocation.watchPosition(
      handlePosition,
      (e) => {
        setError(e.code === 1 ? "اسمح للمتصفح باستخدام الموقع من إعدادات الموقع." : "تعذر تحديث موقعك. جرّب اختيار البداية من الخريطة.");
        stopTracking();
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 10000 }
    );
  }

  async function searchPlace(query, type) {
    const isSource = type === "source";
    const setBusySearch = isSource ? setSearchingSource : setSearchingDestination;
    const setResults = isSource ? setSourceResults : setDestinationResults;
    setError("");
    if (!query.trim()) {
      setError("اكتب اسم المكان الأول.");
      return;
    }
    setBusySearch(true);
    setResults([]);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=eg&limit=5&addressdetails=1&q=${encodeURIComponent(query.trim())}`;
      const response = await fetch(url);
      if (!response.ok) throw new Error("تعذر البحث عن المكان.");
      const results = await response.json();
      const valid = results.map(item => ({
        label: item.display_name,
        point: [Number(item.lat), Number(item.lon)]
      })).filter(item => pointInPolygon(item.point, EGYPT_OUTLINE));
      setResults(valid);
      if (!valid.length) setError("ملقيناش المكان داخل نطاق مصر. جرّب اسم أوضح أو اختاره على الخريطة.");
    } catch (e) {
      setError("تعذر البحث عن المكان حاليًا. تقدر تختاره مباشرة من الخريطة.");
    } finally {
      setBusySearch(false);
    }
  }

  function selectSearchResult(result, type) {
    if (type === "source") {
      setSource(result.point);
      setSourceLabel(result.label);
      setSourceResults([]);
    } else {
      setDestination(result.point);
      setDestinationLabel(result.label);
      setDestinationResults([]);
    }
    setFocus(result.point);
    setPickMode(type === "source" ? "destination" : "source");
    setError("");
  }

  async function findRoutes() {
    setError("");
    setRoutes([]);
    setWarnings([]);
    setSelected(0);
    if (!source || !destination) { setError("حدد نقطة البداية والوجهة أولًا."); return; }
    await requestRoutes(source, destination, departure, weights, false);
  }

  const mapMarkers = useMemo(() => ({ source, destination }), [source, destination]);
  const pieces = useMemo(() => routes[selected] ? routeGeometry(routes[selected], source, destination) : [], [routes, selected, source, destination]);
  const fitPoints = useMemo(() => pieces.flatMap(p => p.pts), [pieces]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-mark">EG</div>
        <div><div className="eyebrow">MULTIMODAL TRANSPORT</div><h1>Egypt Route Planner</h1></div>
        <span className="status-pill"><i /> AI service client</span>
      </header>

      <main className="layout">
        <section className="panel controls">
          <div className="section-heading"><div><span className="step">01</span><h2>حدد رحلتك</h2></div><p>اختار البداية والوجهة على خريطة مصر</p></div>

          <div className="location-card">
            <div className="loc-icon start">A</div>
            <div className="loc-content"><strong>Source · نقطة البداية</strong><span>{sourceLabel}</span><small>{formatCoord(source)}</small></div>
            <button className="secondary" onClick={useMyLocation}>{tracking ? "■ إيقاف التتبع" : "◎ موقعي"}</button>
          </div>
          <div className="place-search">
            <label className="field-label">أو ابحث عن نقطة البداية بالاسم</label>
            <div className="search-row">
              <input className="field" value={sourceSearch} onChange={e => setSourceSearch(e.target.value)} placeholder="مثال: محطة رمسيس، جامعة القاهرة" onKeyDown={e => e.key === "Enter" && searchPlace(sourceSearch, "source")} />
              <button className="secondary" onClick={() => searchPlace(sourceSearch, "source")} disabled={searchingSource}>{searchingSource ? "بحث..." : "بحث"}</button>
            </div>
            {sourceResults.map((result, i) => <button className="search-result" key={i} onClick={() => selectSearchResult(result, "source")}>{result.label}</button>)}
          </div>
          <div className="location-card">
            <div className="loc-icon end">B</div>
            <div className="loc-content"><strong>Destination · الوجهة</strong><span>{destinationLabel || "اضغط على الخريطة لاختيار الوجهة"}</span><small>{formatCoord(destination)}</small></div>
            <button className="secondary" onClick={() => setPickMode("destination")}>اختار</button>
          </div>
          <div className="place-search">
            <label className="field-label">أو ابحث عن الوجهة بالاسم</label>
            <div className="search-row">
              <input className="field" value={destinationSearch} onChange={e => setDestinationSearch(e.target.value)} placeholder="مثال: مول مصر، مكتبة الإسكندرية" onKeyDown={e => e.key === "Enter" && searchPlace(destinationSearch, "destination")} />
              <button className="secondary" onClick={() => searchPlace(destinationSearch, "destination")} disabled={searchingDestination}>{searchingDestination ? "بحث..." : "بحث"}</button>
            </div>
            {destinationResults.map((result, i) => <button className="search-result" key={i} onClick={() => selectSearchResult(result, "destination")}>{result.label}</button>)}
          </div>

          <div className="pick-switch">
            <span>النقطة التي ستحددها عند الضغط على الخريطة:</span>
            <div className="switch-buttons">
              <button className={pickMode === "source" ? "active" : ""} onClick={() => setPickMode("source")}>البداية A</button>
              <button className={pickMode === "destination" ? "active" : ""} onClick={() => setPickMode("destination")}>الوجهة B</button>
            </div>
          </div>

          <label className="field-label">موعد التحرك</label>
          <input className="field" type="datetime-local" value={departure} onChange={e => setDeparture(e.target.value)} />

          <div className="section-heading compact"><div><span className="step">02</span><h2>أولوية الرحلة</h2></div></div>
          <p className="hint">اختار المعيار الأهم بالنسبة لك، وسيتم ترتيب المسارات بناءً عليه.</p>
          <div className="switch-buttons priority-buttons">
            <button type="button" className={priority === "time" ? "active" : ""} onClick={() => setPriority("time")}>⏱ الأسرع</button>
            <button type="button" className={priority === "cost" ? "active" : ""} onClick={() => setPriority("cost")}>💰 الأوفر</button>
            <button type="button" className={priority === "transfers" ? "active" : ""} onClick={() => setPriority("transfers")}>🔄 أقل تحويلات</button>
          </div>

          <button className="primary" onClick={findRoutes} disabled={busy}>{busy ? "جاري البحث..." : "ابحث عن أفضل المسارات  →"}</button>
          {error && <div className="alert">{error}</div>}
          <p className="privacy">لن يتم تحديد موقعك إلا بعد الضغط على زر «موقعي» وموافقتك من المتصفح.</p>
          {tracking && <p className="hint live-status">● تتبع الموقع مباشر — تحديث تلقائي للمسارات عند الحركة وبشكل دوري.</p>}
        </section>

        <section className="map-panel">
          <div className="map-title"><div><span className="step">MAP</span><h2>خريطة مصر</h2></div><span className="map-instruction">اضغط على الخريطة لتحديد {pickMode === "source" ? "البداية A" : "الوجهة B"}</span></div>
          <MapContainer center={mapCenter} zoom={6} scrollWheelZoom className="map">
            <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            <MapClickHandler enabled={true} onPick={pickPoint} />
            <MapFocus target={focus} />
            <FitRoute points={fitPoints} />
            {pieces.map((p, i) => (
              <Polyline key={i} positions={p.pts} pathOptions={{ color: p.color, weight: p.dashed ? 4 : 6, dashArray: p.dashed ? "3 10" : undefined, opacity: 0.9 }}>
                <Tooltip sticky>{prettyMode(p.label) || p.label}</Tooltip>
              </Polyline>
            ))}
            {routes[selected]?.legs?.filter(l => l.kind === "ride").flatMap((l, i) => [l.path[0], l.path[l.path.length - 1]].map((pt, k) => (
              <CircleMarker key={`${i}-${k}`} center={pt} radius={5} pathOptions={{ color: "#183e4e", fillColor: "#fff", fillOpacity: 1, weight: 2 }}>
                <Tooltip>{k === 0 ? l.from : l.to}</Tooltip>
              </CircleMarker>
            )))}
            {mapMarkers.source && <Marker position={mapMarkers.source} icon={sourceIcon} />}
            {mapMarkers.destination && <Marker position={mapMarkers.destination} icon={destinationIcon} />}
          </MapContainer>
          <div className="map-legend"><span><i className="green-dot"/> البداية</span><span><i className="red-dot"/> الوجهة</span><span className="hint">النطاق الجغرافي المعروض: مصر</span></div>
        </section>
      </main>

      <section className="results">
        <div className="results-heading"><div><span className="step">03</span><h2>نتائج المسارات</h2></div><span>{routes.length ? `${routes.length} خيارات` : "بانتظار البحث"}</span></div>
        {warnings.map((w,i)=><div className="warning" key={i}>{w}</div>)}
        {assumptions && <div className="assumptions"><strong>ملاحظات البيانات:</strong> {assumptions.fares || ""} {assumptions.prediction || ""}</div>}
        {routes.length === 0 ? <div className="empty-state">حدد نقطة البداية والوجهة، ثم اضغط «ابحث عن أفضل المسارات» لعرض النتائج هنا.</div> :
          <div className="route-grid">{routes.map((r,i)=><article className={`route-card ${i===0?"recommended":""} ${i===selected?"selected":""}`} key={r.rank || i} onClick={() => setSelected(i)}>
            <div className="route-card-head"><div><span className="route-kicker">OPTION {r.rank || i+1}</span><h3>{r.badges?.includes("recommended") ? "المسار المقترح" : `اختيار ${r.rank || i+1}`}</h3></div><div className="score">Score<br/><b>{r.score}</b></div></div>
            <div className="metrics"><div><b>{r.total_minutes}</b><span>دقيقة</span></div><div><b>{r.fare_egp}</b><span>جنيه</span></div><div><b>{r.distance_km}</b><span>كم</span></div><div><b>{r.transfers}</b><span>تحويلات</span></div></div>
            <div className="badges">{(r.badges || []).map(b=><span key={b}>{({recommended:"موصى به",fastest:"الأسرع",cheapest:"الأرخص",fewest_transfers:"أقل تحويلات",best_balanced:"متوازن"})[b] || b}</span>)}</div>
            <div className="legs">{(r.legs || []).map((leg,j)=><div className="leg" key={j}><div className="leg-line"/><div><strong>{leg.from || "نقطة البداية"} → {leg.to || "الوجهة"}</strong><span>{prettyMode(leg.mode)} · {leg.minutes} دقيقة{leg.fare_egp != null ? ` · ${leg.fare_egp} جنيه` : ""}</span></div></div>)}</div>
            {r.legs?.some(l => l.kind === "access") && <p className="hint">مشوار المواصلات (تاكسي/ميكروباص) من/إلى المحطة تقدير بأرقام افتراضية، مش بيانات حقيقية.</p>}
            {r.explanation_ar && <p className="explanation">{r.explanation_ar}</p>}
            {r.violations?.length > 0 && <p className="warning">{r.violations.join("، ")}</p>}
          </article>)}</div>
        }
      </section>
      <footer>Graduation Project · AI Route Recommendation · Map data © OpenStreetMap contributors</footer>
    </div>
  );
}
