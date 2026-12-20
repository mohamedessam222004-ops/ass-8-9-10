"""Prints a recommendation for a few user types. Run with the service up:  python scripts/demo.py"""
import json, urllib.request
URL = "http://localhost:8000/recommend"
USERS = {
    "Cost-sensitive": dict(time_weight=0.1, cost_weight=0.8, transfer_weight=0.1),
    "Time-sensitive": dict(time_weight=0.8, cost_weight=0.1, transfer_weight=0.1),
}
for who, prefs in USERS.items():
    body = {"origin": {"name": "Ramses Station"}, "destination": {"name": "Juhayna"},
            "departure_time": "2026-11-02T08:00:00", "preferences": prefs}
    req = urllib.request.Request(URL, json.dumps(body).encode(), {"Content-Type": "application/json"})
    top = json.load(urllib.request.urlopen(req))["routes"][0]
    print(f"{who}: {top['total_minutes']} min, {top['fare_egp']} EGP, {top['transfers']} transfers, {top['modes']}")
    print("  ", top["explanation_en"])
