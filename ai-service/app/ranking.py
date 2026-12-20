"""Personalised ranking (cold-start, preference-based). Implements the normalised score from the design doc:
S(r) = wt*T/Tmax + wc*C/Cmax + wd*D/Dmax + wx*X/Xmax   (lower = better)
A learning-to-rank model can replace score_candidates() later, once route_interactions data exists."""
from __future__ import annotations

PREFERRED_MODE_BONUS = 0.10      # assumption: subtracted from the score, scaled by share of ride time on preferred modes
CONSTRAINT_PENALTY = 1.0         # added when a candidate breaks a limit and no candidate satisfies all limits


def normalise_weights(p) -> dict:
    w = {"time": p.time_weight, "cost": p.cost_weight, "transfer": p.transfer_weight, "distance": p.distance_weight}
    total = sum(w.values())
    if total <= 0:
        w, total = {"time": 1, "cost": 1, "transfer": 1, "distance": 0}, 3
    return {k: v / total for k, v in w.items()}


def _score(c, w, mx):
    return (w["time"] * c["total_minutes"] / mx["time"] + w["cost"] * c["fare_egp"] / mx["cost"]
            + w["distance"] * c["distance_km"] / mx["distance"] + w["transfer"] * c["transfers"] / mx["transfer"])


def _preferred_share(c, preferred):
    rides = [l for l in c["legs"] if l["kind"] == "ride"]
    total = sum(l["ride_minutes"] for l in rides) or 1
    return sum(l["ride_minutes"] for l in rides if l["mode"] in preferred) / total


def rank(cands: list[dict], prefs) -> tuple[list[dict], dict, list[str]]:
    warnings = []
    w = normalise_weights(prefs)
    for c in cands:
        c["violations"] = []
        if prefs.max_transfers is not None and c["transfers"] > prefs.max_transfers:
            c["violations"].append(f"transfers {c['transfers']} > max {prefs.max_transfers}")
        if prefs.max_walking_minutes is not None and c["walking_minutes"] > prefs.max_walking_minutes:
            c["violations"].append(f"walking {c['walking_minutes']} min > max {prefs.max_walking_minutes}")
    ok = [c for c in cands if not c["violations"]]
    if not ok and cands:
        warnings.append("No route satisfies all your limits; showing the closest options.")
    pool = ok or cands
    mx = {"time": max(c["total_minutes"] for c in pool) or 1, "cost": max(c["fare_egp"] for c in pool) or 1,
          "distance": max(c["distance_km"] for c in pool) or 1, "transfer": max(c["transfers"] for c in pool) or 1}
    preferred = set(prefs.preferred_modes)
    for c in cands:
        s = _score(c, w, mx)
        if preferred:
            s -= PREFERRED_MODE_BONUS * _preferred_share(c, preferred)
        if c["violations"]:
            s += CONSTRAINT_PENALTY
        c["score"] = round(s, 4)
    ranked = sorted(cands, key=lambda c: c["score"])
    badges = {
        "fastest": min(cands, key=lambda c: (c["total_minutes"], c["fare_egp"])),
        "cheapest": min(cands, key=lambda c: (c["fare_egp"], c["total_minutes"])),
        "fewest_transfers": min(cands, key=lambda c: (c["transfers"], c["total_minutes"])),
    }
    bal_w = {"time": .25, "cost": .25, "transfer": .25, "distance": .25}
    badges["best_balanced"] = min(cands, key=lambda c: _score(c, bal_w, mx))
    for i, c in enumerate(ranked, 1):
        c["rank"] = i
        c["badges"] = [b for b, bc in badges.items() if bc is c]
    ranked[0]["badges"].insert(0, "recommended")
    _explain(ranked, badges, w)
    return ranked, w, warnings


def _explain(ranked, badges, w):
    top, fast, cheap = ranked[0], badges["fastest"], badges["cheapest"]
    pct = {k: round(v * 100) for k, v in w.items() if v > 0}
    en = [f"Best match for your priorities ({', '.join(f'{k} {v}%' for k, v in pct.items())})."]
    ar_names = {"time": "الوقت", "cost": "السعر", "transfer": "التحويلات", "distance": "المسافة"}
    ar = [f"أنسب رحلة لأولوياتك ({'، '.join(f'{ar_names[k]} {v}%' for k, v in pct.items())})."]
    if top is not fast:
        d = round(top["total_minutes"] - fast["total_minutes"])
        s = round(fast["fare_egp"] - top["fare_egp"], 2)
        if s > 0:
            en.append(f"Takes {d} min longer than the fastest route but costs {s} EGP less.")
            ar.append(f"أبطأ من الأسرع بـ {d} دقيقة لكن أرخص بـ {s} جنيه.")
        elif s < 0:
            en.append(f"Takes {d} min longer than the fastest route and costs {-s} EGP more.")
            ar.append(f"أبطأ من الأسرع بـ {d} دقيقة وأغلى بـ {-s} جنيه.")
    else:
        en.append("It is also the fastest route.")
        ar.append("وهي كمان الأسرع.")
    if top is not cheap and cheap["fare_egp"] < top["fare_egp"]:
        extra = round(top["fare_egp"] - cheap["fare_egp"], 2)
        saved = round(cheap["total_minutes"] - top["total_minutes"])
        en.append(f"The cheapest option saves {extra} EGP but takes {max(saved, 0)} min longer.")
        ar.append(f"الأرخص بيوفر {extra} جنيه لكن أطول بـ {max(saved, 0)} دقيقة.")
    top["explanation_en"], top["explanation_ar"] = " ".join(en), " ".join(ar)
    for c in ranked[1:]:
        c["explanation_en"] = f"Ranked #{c['rank']}: lower match with your priorities."
        c["explanation_ar"] = f"الترتيب #{c['rank']}: أقل توافقاً مع أولوياتك."
