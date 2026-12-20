"""Transport network model, loaded from the teammate's database (network_nodes / network_edges / routes)."""
from __future__ import annotations
import math
from dataclasses import dataclass, field
from collections import defaultdict
from . import config


def haversine_km(lat1, lon1, lat2, lon2) -> float:
    p = math.pi / 180
    a = (math.sin((lat2 - lat1) * p / 2) ** 2
         + math.cos(lat1 * p) * math.cos(lat2 * p) * math.sin((lon2 - lon1) * p / 2) ** 2)
    return 12742 * math.asin(math.sqrt(a))


@dataclass
class Node:
    id: int
    name: str
    mode: str
    lat: float | None = None
    lon: float | None = None
    station_id: int | None = None
    catalog_id: int | None = None      # id in transit_station_catalog (what the Node booking app uses)
    name_ar: str | None = None


@dataclass(frozen=True)
class Edge:
    id: int
    src: int
    dst: int
    route_id: int
    mode: str                          # 'transfer' = walking/interchange link between modes
    dist_m: float
    time_s: float
    congestion: float


@dataclass
class Route:
    id: int
    name_en: str
    name_ar: str
    mode: str
    base_fare: float


@dataclass
class Network:
    nodes: dict[int, Node] = field(default_factory=dict)
    routes: dict[int, Route] = field(default_factory=dict)
    adj: dict[int, list[Edge]] = field(default_factory=lambda: defaultdict(list))

    # ---- construction ------------------------------------------------------
    @classmethod
    def from_rows(cls, nodes, edges, routes, catalog=()):
        net = cls()
        cat = {(c["mode"].lower(), c["name_en"].strip().lower()): c for c in catalog}
        for n in nodes:
            c = cat.get((n["transport_type"].lower(), n["name_en"].strip().lower()))
            net.nodes[int(n["id"])] = Node(
                id=int(n["id"]), name=n["name_en"], mode=n["transport_type"],
                station_id=int(n["station_id"]) if n.get("station_id") else None,
                catalog_id=int(c["catalog_id"]) if c else None,
                name_ar=c["name_ar"] if c else None)
        for r in routes:
            net.routes[int(r["id"])] = Route(int(r["id"]), r["name_en"], r["name_ar"],
                                             r["transport_type"], float(r["base_fare"] or 0))
        best: dict[tuple, Edge] = {}

        def add(src, dst, e, seconds):
            if src not in net.nodes or dst not in net.nodes:
                return
            key = (src, dst, int(e["route_id"]))
            edge = Edge(int(e["id"]), src, dst, int(e["route_id"]), e["transport_type"],
                        float(e["distance_meters"]), float(seconds), float(e["congestion_factor"]))
            if key not in best or edge.time_s < best[key].time_s:
                best[key] = edge

        for e in edges:
            s, t = int(e["source"]), int(e["target"])
            add(s, t, e, e["travel_time_seconds"])
            rc = float(e["reverse_cost"])
            if rc >= 0:                                  # reverse_cost = -1 means one-way (pgRouting convention)
                add(t, s, e, rc)
            # node coordinates are derived from edge endpoints, so PostGIS is not needed
            for nid, lon, lat in ((s, e["x1"], e["y1"]), (t, e["x2"], e["y2"])):
                if nid in net.nodes and net.nodes[nid].lat is None:
                    net.nodes[nid].lat, net.nodes[nid].lon = float(lat), float(lon)
        for edge in best.values():
            net.adj[edge.src].append(edge)
        return net

    # ---- lookups -----------------------------------------------------------
    def find_by_name(self, name: str, mode: str | None = None) -> list[Node]:
        q = name.strip().lower()
        pool = [n for n in self.nodes.values() if n.lat is not None and (not mode or n.mode == mode)]
        exact = [n for n in pool if n.name.lower() == q or (n.name_ar or "") == name.strip()]
        return exact or [n for n in pool if q in n.name.lower() or q in (n.name_ar or "")]

    def nearest(self, lat, lon, max_km=config.MAX_ACCESS_KM, limit=config.SNAP_LIMIT):
        """Nearest connected station of EACH mode within max_km -> [(km, Node)] sorted by distance."""
        best = {}
        for n in self.nodes.values():
            if n.lat is None or not self.adj.get(n.id):
                continue
            d = haversine_km(lat, lon, n.lat, n.lon)
            if d <= max_km and (n.mode not in best or d < best[n.mode][0]):
                best[n.mode] = (d, n)
        return sorted(best.values(), key=lambda x: x[0])[:limit]
