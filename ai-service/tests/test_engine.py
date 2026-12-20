from datetime import datetime
from app.prediction import BaselinePredictor
from app.route_engine import plan, Access
from app.ranking import rank
from app.schemas import Preferences

DEPART = datetime(2026, 11, 2, 8, 0)


def ids(net, name):
    return [Access(n.id) for n in net.find_by_name(name)]


def candidates(net, a, b, **kw):
    return plan(net, BaselinePredictor(), ids(net, a), ids(net, b), DEPART, **kw)


def test_network_loaded_from_teammate_db(net):
    assert len(net.nodes) == 253 and len(net.routes) == 27
    assert all(n.lat is not None for n in net.nodes.values() if net.adj.get(n.id))


def test_one_way_edges_are_respected():
    # pgRouting convention: reverse_cost = -1 means no travel in the reverse direction
    from app.graph import Network
    nodes = [{"id": i, "station_id": None, "name_en": n, "transport_type": "metro"} for i, n in ((1, "A"), (2, "B"), (3, "C"))]
    routes = [{"id": 1, "name_en": "L1", "name_ar": "x", "transport_type": "metro", "base_fare": "0"}]
    row = lambda i, s, t, rc: {"id": i, "source": s, "target": t, "route_id": 1, "transport_type": "metro",
                               "distance_meters": 1000, "travel_time_seconds": 100, "congestion_factor": 1,
                               "reverse_cost": rc, "x1": 31.0, "y1": 30.0, "x2": 31.1, "y2": 30.1}
    net = Network.from_rows(nodes, [row(1, 1, 2, -1), row(2, 2, 3, 120)], routes)
    assert [e.dst for e in net.adj[1]] == [2]                       # A->B only
    assert not any(e.dst == 1 for e in net.adj[2])                  # no B->A
    assert {e.dst for e in net.adj[3]} == {2} and net.adj[3][0].time_s == 120   # reverse_cost used as reverse time


def test_every_candidate_is_a_connected_valid_journey(net):
    edge_set = {(e.src, e.dst, e.route_id) for es in net.adj.values() for e in es}
    for a, b in [("Helwan", "Juhayna"), ("Ramses Station", "Juhayna"), ("Attaba", "Hadayek October")]:
        cands = candidates(net, a, b)
        assert cands, (a, b)
        for c in cands:
            moves = [l for l in c["legs"] if l["kind"] != "walk"]
            for x, y in zip(moves, moves[1:]):
                assert x["to_node"] == y["from_node"]                  # legs are connected
            for l in moves:
                assert l["from_node"] in net.nodes and l["to_node"] in net.nodes
            assert abs(c["total_minutes"] - sum(l["minutes"] for l in c["legs"])) < 0.2
            assert c["fare_egp"] == round(sum(l["fare_egp"] for l in c["legs"] if "fare_egp" in l), 2)
            assert c["transfers"] == sum(l["kind"] == "ride" for l in c["legs"]) - 1


def test_avoided_mode_is_never_used(net):
    for c in candidates(net, "Helwan", "Juhayna", avoid=frozenset({"monorail"})):
        assert "monorail" not in c["modes"]


def test_preferences_change_the_recommendation(net):
    cands = candidates(net, "Ramses Station", "Juhayna")
    fast = rank([dict(c) for c in cands], Preferences(time_weight=1, cost_weight=0, transfer_weight=0))[0][0]
    cheap = rank([dict(c) for c in cands], Preferences(time_weight=0, cost_weight=1, transfer_weight=0))[0][0]
    assert fast["total_minutes"] < cheap["total_minutes"] and fast["fare_egp"] > cheap["fare_egp"]


def test_hard_limits_filter_then_warn(net):
    cands = candidates(net, "Helwan", "Juhayna")
    ranked, _, warn = rank([dict(c) for c in cands], Preferences(max_transfers=0))
    assert warn and ranked[0]["violations"]            # nothing satisfies 0 transfers -> warned, not crashed


def test_peak_hour_slows_only_road_modes(net):
    p = BaselinePredictor()
    brt = next(e for es in net.adj.values() for e in es if e.mode == "brt")
    metro = next(e for es in net.adj.values() for e in es if e.mode == "metro")
    off, peak = datetime(2026, 11, 2, 12), datetime(2026, 11, 2, 8)
    assert p.edge_seconds(brt, peak) > p.edge_seconds(brt, off)
    assert p.edge_seconds(metro, peak) == p.edge_seconds(metro, off)


def test_far_point_gets_road_access_leg_with_placeholder_fare(net):
    from app.route_engine import snap_place
    near = snap_place(net, None, 29.8497, 31.3345)          # ~ next to Helwan metro
    far = snap_place(net, None, 30.00, 31.55)                # tens of km from any station?
    assert near[0].mode == "walk" and near[0].fare == 0
    assert all(a.mode == "road" and a.fare > 0 and a.seconds > 300 for a in far if a.km > 0.8)


def test_every_ride_has_a_path_for_the_map(net):
    for c in candidates(net, "Helwan", "Juhayna"):
        for l in c["legs"]:
            if l["kind"] in ("ride", "transfer"):
                assert len(l["path"]) >= 2 and all(len(p) == 2 for p in l["path"])
