import os
import uuid
from contextlib import asynccontextmanager
from datetime import datetime
from fastapi import FastAPI, HTTPException, Query
from . import config
from .data_source import load_network
from .prediction import BaselinePredictor
from .ranking import rank
from .route_engine import plan, snap_place
from .graph import haversine_km
from .schemas import Place, RecommendRequest

STATE: dict = {}


@asynccontextmanager
async def lifespan(app):
    STATE["net"], STATE["pred"] = load_network(), BaselinePredictor()
    yield


# production: no interactive docs / OpenAPI schema (the service only listens on 127.0.0.1 anyway)
_PROD = os.getenv("APP_ENV", "").lower() == "production"
app = FastAPI(
    title="Multimodal Route Recommendation AI Service", version="0.1.0", lifespan=lifespan,
    docs_url=None if _PROD else "/docs", redoc_url=None if _PROD else "/redoc", openapi_url=None if _PROD else "/openapi.json",
)


def _node_dict(n):
    return {"node_id": n.id, "name": n.name, "name_ar": n.name_ar, "mode": n.mode,
            "lat": n.lat, "lon": n.lon, "catalog_id": n.catalog_id}


def resolve(place: Place, net, label: str):
    """-> [Access]"""
    if place.node_id:
        if place.node_id not in net.nodes:
            raise HTTPException(404, f"{label}: node_id {place.node_id} not found")
        return snap_place(net, [place.node_id])
    if place.catalog_id:
        ids = [n.id for n in net.nodes.values() if n.catalog_id == place.catalog_id]
        if not ids:
            raise HTTPException(404, f"{label}: catalog_id {place.catalog_id} is not in the routing network")
        return snap_place(net, ids)
    # Coordinates take priority over the display name. The frontend may send
    # names such as "GPS location" or "Selected destination" for UI purposes;
    # these are labels, not station names.
    if place.lat is not None and place.lon is not None:
        if not (-90 <= place.lat <= 90 and -180 <= place.lon <= 180):
            raise HTTPException(422, f"{label}: invalid latitude/longitude")
        snapped = snap_place(net, None, place.lat, place.lon)
        if not snapped:
            raise HTTPException(
                422,
                f"{label}: no transport station within {config.MAX_ACCESS_KM} km. "
                "The selected area may be outside the available transport network."
            )
        return snapped
    if place.name:
        hits = net.find_by_name(place.name, place.mode and place.mode.lower())
        names = sorted({n.name for n in hits})
        if not hits:
            raise HTTPException(404, f"{label}: no station matches '{place.name}'")
        if len(names) > 1:
            raise HTTPException(422, {"message": f"{label}: '{place.name}' is ambiguous", "matches": names[:10]})
        return snap_place(net, [n.id for n in hits])
    raise HTTPException(422, f"{label}: provide coordinates, a station name, catalog_id, or node_id")


@app.get("/health")
def health():
    net = STATE["net"]
    return {"status": "ok", "source": config.GRAPH_SOURCE, "nodes": len(net.nodes),
            "edges": sum(len(v) for v in net.adj.values()), "prediction": STATE["pred"].name}


@app.get("/stations")
def stations(q: str = Query(..., min_length=1), mode: str | None = None, limit: int = 20):
    return [_node_dict(n) for n in STATE["net"].find_by_name(q, mode and mode.lower())[:limit]]


@app.post("/recommend")
def recommend(req: RecommendRequest):
    net, pred = STATE["net"], STATE["pred"]
    starts, ends = resolve(req.origin, net, "origin"), resolve(req.destination, net, "destination")
    o, d = req.origin, req.destination
    both_stations = all(x.lat is None or x.lon is None for x in (o, d))
    if both_stations and {a.node for a in starts} & {a.node for a in ends}:
        raise HTTPException(422, "origin and destination are the same place")
    if None not in (o.lat, o.lon, d.lat, d.lon) and haversine_km(o.lat, o.lon, d.lat, d.lon) < config.WALK_MAX_KM:
        raise HTTPException(422, "origin and destination are very close to each other: walking is enough")
    depart = req.departure_time or datetime.now()
    avoid = frozenset(m.lower() for m in req.preferences.avoided_modes)
    cands = plan(net, pred, starts, ends, depart, avoid, req.max_candidates)
    if not cands:
        raise HTTPException(404, "No journey found between these places with the given restrictions")
    ranked, weights, warnings = rank(cands, req.preferences)
    for c in ranked:
        c.pop("_signature", None)
    placeholder = any(l.get("fare_source") == "placeholder" for c in ranked for l in c["legs"])
    return {
        "recommendation_id": str(uuid.uuid4()),
        "departure_time": depart.isoformat(),
        "weights_used": {k: round(v, 3) for k, v in weights.items()},
        "routes": ranked,
        "warnings": warnings,
        "assumptions": {
            "prediction": f"{pred.name}: schedule-based estimate, not a trained model (no historical trip data yet)",
            "fares": "placeholder demo fares (database fares are all 0)" if placeholder else "from database",
        },
    }
