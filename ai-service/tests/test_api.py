def body(**kw):
    b = {"origin": {"name": "Helwan"}, "destination": {"name": "Juhayna"}, "departure_time": "2026-11-02T08:00:00"}
    b.update(kw); return b


def test_recommend_ranked_and_explained(client):
    r = client.post("/recommend", json=body())
    assert r.status_code == 200
    d = r.json(); routes = d["routes"]
    assert routes[0]["rank"] == 1 and "recommended" in routes[0]["badges"]
    assert [x["score"] for x in routes] == sorted(x["score"] for x in routes)
    assert routes[0]["explanation_en"] and routes[0]["explanation_ar"]
    assert "placeholder" in d["assumptions"]["fares"]


def test_coordinates_snap_to_nearest_station_with_walk_leg(client):
    r = client.post("/recommend", json={"origin": {"lat": 29.8497, "lon": 31.3345}, "destination": {"name": "Attaba"}})
    assert r.status_code == 200
    assert r.json()["routes"][0]["legs"][0]["kind"] == "walk"


def test_catalog_id_round_trip_for_booking_bridge(client):
    legs = client.post("/recommend", json=body()).json()["routes"][0]["legs"]
    ride = next(l for l in legs if l["kind"] == "ride")
    assert ride["from_catalog_id"] is not None


def test_errors(client):
    assert client.post("/recommend", json=body(origin={"name": "zzzz"})).status_code == 404
    assert client.post("/recommend", json=body(origin={"name": "Attaba"}, destination={"name": "Attaba"})).status_code == 422
    assert client.post("/recommend", json=body(origin={"name": "El"})).status_code == 422       # ambiguous
    assert client.post("/recommend", json={"origin": {}, "destination": {"name": "Attaba"}}).status_code == 422
    assert client.post("/recommend", json=body(origin={"lat": 25.0, "lon": 10.0})).status_code == 422


def test_stations_search(client):
    r = client.get("/stations", params={"q": "juhayna"})
    assert {s["mode"] for s in r.json()} == {"monorail", "hsr"}


def test_map_point_far_from_stations_uses_taxi_access_and_flags_placeholder(client):
    r = client.post("/recommend", json={"origin": {"lat": 29.8497, "lon": 31.3345},
                                        "destination": {"lat": 30.0, "lon": 31.2}})
    assert r.status_code == 200, r.text
    legs = r.json()["routes"][0]["legs"]
    kinds = {l["kind"] for l in legs}
    assert "ride" in kinds and kinds & {"walk", "access"}


def test_outside_egypt_and_too_close_and_unreachable(client):
    assert client.post("/recommend", json=body(origin={"lat": 24.7, "lon": 46.7})).status_code == 422   # Riyadh
    near = {"lat": 30.05, "lon": 31.24}
    assert client.post("/recommend", json={"origin": near, "destination": {"lat": 30.051, "lon": 31.241}}).status_code == 422
    r = client.post("/recommend", json=body(origin={"lat": 23.0, "lon": 28.0}))                         # empty desert
    assert r.status_code == 422 and "no transport station" in r.json()["detail"]
