"""Route engine: decides which journeys are POSSIBLE. (The AI layer decides which are best for the user.)

Dijkstra runs over states (station, current_route). Boarding a new vehicle costs waiting time, the
deterministic fare and a per-boarding penalty, so transfers and fares are modelled exactly, not guessed.
Several cost profiles + edge penalties give a small set of genuinely different candidate journeys."""
from __future__ import annotations
import heapq, itertools
from dataclasses import dataclass
from datetime import datetime
from .graph import Network, haversine_km
from .prediction import BaselinePredictor
from . import fares as fare_mod


@dataclass(frozen=True)
class Access:
    """First/last mile between a place and a station: walking, or a taxi/microbus when it is far."""
    node: int
    seconds: float = 0.0
    km: float = 0.0
    mode: str = "walk"          # 'walk' | 'road'
    fare: float = 0.0


@dataclass(frozen=True)
class Profile:
    name: str
    per_minute: float
    per_egp: float
    per_boarding: float        # extra "minutes" charged for every boarding (discourages transfers)


PROFILES = [
    Profile("fastest", 1.0, 0.0, 0.5),
    Profile("cheapest", 0.02, 1.0, 0.0),
    Profile("fewest_transfers", 0.3, 0.0, 40.0),
    Profile("balanced", 1.0, 0.4, 6.0),
]


def _dijkstra(net, pred, route_fare, starts, ends, depart, prof, avoid, edge_pen):
    heap, dist, prev, tie = [], {}, {}, itertools.count()
    for a in starts:
        st, node = (a.node, None), a.node
        c = prof.per_minute * a.seconds / 60 + prof.per_egp * a.fare
        if c < dist.get(st, float("inf")):
            dist[st], prev[st] = c, None
            heapq.heappush(heap, (c, next(tie), st))
    best = None
    while heap:
        c, _, st = heapq.heappop(heap)
        if c > dist.get(st, float("inf")):
            continue
        if best and c >= best[0]:
            break
        u, r = st
        if u in ends and prev[st] is not None:             # must actually travel, not just walk in and out
            total = c + prof.per_minute * ends[u].seconds / 60 + prof.per_egp * ends[u].fare
            if best is None or total < best[0]:
                best = (total, st)
        for e in net.adj.get(u, ()):
            if e.mode in avoid:
                continue
            minutes = pred.edge_seconds(e, depart) / 60
            cost = prof.per_minute * minutes
            if e.mode != "transfer" and e.route_id != r:          # boarding a new vehicle
                cost += (prof.per_minute * pred.wait_minutes(e.mode, depart)
                         + prof.per_egp * route_fare[e.route_id] + prof.per_boarding)
            cost *= edge_pen.get(e.id, 1.0)
            ns, nc = (e.dst, e.route_id), c + cost
            if nc < dist.get(ns, float("inf")):
                dist[ns], prev[ns] = nc, (st, e)
                heapq.heappush(heap, (nc, next(tie), ns))
    if not best:
        return None
    edges, st = [], best[1]
    while prev[st] is not None:
        st, e = prev[st][0], prev[st][1]
        edges.append(e)
    edges.reverse()
    return st[0], best[1][0], edges


def _access_leg(net, acc: Access, is_start: bool):
    n = net.nodes[acc.node]
    leg = {"kind": "walk" if acc.mode == "walk" else "access", "mode": acc.mode,
           "minutes": round(acc.seconds / 60, 1), "distance_km": round(acc.km, 2),
           "fare_egp": round(acc.fare, 2), "fare_source": "placeholder" if acc.fare else "free",
           "station_lat": n.lat, "station_lon": n.lon}
    leg.update({"to_node": n.id, "to": n.name} if is_start else {"from_node": n.id, "from": n.name})
    return leg


def _path(net, grp):
    pts = [grp[0].src] + [e.dst for e in grp]
    return [[net.nodes[i].lat, net.nodes[i].lon] for i in pts]


def _describe(net, pred, depart, edges, start_node, end_node, starts, ends):
    legs = []
    sa = next(a for a in starts if a.node == start_node)
    ea = next(a for a in ends if a.node == end_node)
    if sa.seconds:
        legs.append(_access_leg(net, sa, True))
    i = 0
    while i < len(edges):
        j = i
        while j + 1 < len(edges) and edges[j + 1].route_id == edges[i].route_id:
            j += 1
        grp, route = edges[i:j + 1], net.routes[edges[i].route_id]
        mode = grp[0].mode
        ride = sum(pred.edge_seconds(e, depart) for e in grp) / 60
        if mode == "transfer":
            legs.append({"kind": "transfer", "mode": "transfer", "minutes": round(ride, 1),
                         "from_node": grp[0].src, "from": net.nodes[grp[0].src].name,
                         "to_node": grp[-1].dst, "to": net.nodes[grp[-1].dst].name,
                         "distance_km": round(sum(e.dist_m for e in grp) / 1000, 2),
                         "path": _path(net, grp)})
        else:
            fare, src = fare_mod.leg_fare(route)
            wait = pred.wait_minutes(mode, depart)
            legs.append({"kind": "ride", "mode": mode, "route_id": route.id, "route": route.name_en,
                         "from_node": grp[0].src, "from": net.nodes[grp[0].src].name,
                         "to_node": grp[-1].dst, "to": net.nodes[grp[-1].dst].name,
                         "stops": len(grp), "wait_minutes": round(wait, 1),
                         "ride_minutes": round(ride, 1), "minutes": round(ride + wait, 1),
                         "distance_km": round(sum(e.dist_m for e in grp) / 1000, 2),
                         "fare_egp": fare, "fare_source": src,
                         "path": _path(net, grp),
                         "from_catalog_id": net.nodes[grp[0].src].catalog_id,
                         "to_catalog_id": net.nodes[grp[-1].dst].catalog_id})
        i = j + 1
    if ea.seconds:
        legs.append(_access_leg(net, ea, False))
    rides = [l for l in legs if l["kind"] == "ride"]
    walking = sum(l["minutes"] for l in legs if l["kind"] == "walk")
    return {
        "legs": legs,
        "total_minutes": round(sum(l["minutes"] for l in legs), 1),
        "fare_egp": round(sum(l["fare_egp"] for l in legs if "fare_egp" in l), 2),
        "distance_km": round(sum(l.get("distance_km", 0) for l in legs), 2),
        "transfers": max(len(rides) - 1, 0),
        "walking_minutes": round(walking, 1),
        "modes": sorted({l["mode"] for l in rides}),
        "_signature": tuple((l["route_id"], l["from_node"], l["to_node"]) for l in rides),
    }


def snap_place(net: Network, node_ids=None, lat=None, lon=None) -> list[Access]:
    """A place given as station nodes (no access leg) or as a map point (walk if close, taxi/microbus if far)."""
    if node_ids:
        return [Access(n) for n in node_ids]
    from . import config
    out = []
    for km, node in net.nearest(lat, lon):
        street_km = km * config.WALK_DETOUR_FACTOR
        if km <= config.WALK_MAX_KM:
            out.append(Access(node.id, street_km / config.WALK_SPEED_KMH * 3600, street_km, "walk", 0.0))
        else:
            sec = street_km / config.ROAD_SPEED_KMH * 3600 + config.ROAD_PICKUP_MIN * 60
            fare = config.ROAD_FARE_BASE_EGP + config.ROAD_FARE_PER_KM_EGP * street_km
            out.append(Access(node.id, sec, street_km, "road", round(fare, 2)))
    return out


def plan(net, pred, starts, ends, depart: datetime, avoid=frozenset(), max_candidates=6):
    route_fare = {rid: fare_mod.leg_fare(r)[0] for rid, r in net.routes.items()}
    endd = {a.node: a for a in ends}
    found, seen = [], set()
    for prof in PROFILES:
        pen = {}
        for _ in range(3):                                   # re-run with penalised edges for alternatives
            res = _dijkstra(net, pred, route_fare, starts, endd, depart, prof, avoid, pen)
            if not res:
                break
            s, t, edges = res
            cand = _describe(net, pred, depart, edges, s, t, starts, ends)
            if not cand["_signature"]:                       # walked to a station and straight out again
                break
            if cand["_signature"] in seen:
                for e in edges:
                    pen[e.id] = pen.get(e.id, 1.0) * 1.6
                continue
            seen.add(cand["_signature"])
            cand["found_by"] = prof.name
            found.append(cand)
            for e in edges:
                pen[e.id] = pen.get(e.id, 1.0) * 1.6
    return found[:max_candidates] if max_candidates else found
