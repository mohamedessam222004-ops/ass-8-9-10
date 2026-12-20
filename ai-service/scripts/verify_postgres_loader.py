"""Dev check: spins up a throw-away PostgreSQL (pip install pgserver), loads the plain tables from the
backup into it, then proves the live-database loader builds the same network as the backup loader."""
import sys, pathlib, tempfile
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import pgserver, psycopg
from app.pgdump_reader import table_rows
from app.data_source import _from_backup, _from_postgres

backup = sys.argv[1]
TABLES = {
    "network_nodes": "id int, station_id int, name_en text, transport_type text",
    "network_edges": "id int, source int, target int, route_id int, transport_type text, distance_meters float8, "
                     "travel_time_seconds float8, congestion_factor float8, reverse_cost float8, x1 float8, y1 float8, x2 float8, y2 float8",
    "routes": "id int, name_en text, name_ar text, transport_type text, base_fare numeric",
    "transit_station_catalog": "catalog_id bigint, mode text, name_en text, name_ar text",
}
srv = pgserver.get_server(tempfile.mkdtemp())
url = srv.get_uri()
with psycopg.connect(url, autocommit=True) as conn:
    for t, cols in TABLES.items():
        conn.execute(f"CREATE TABLE {t} ({cols})")
        names = [c.split()[0] for c in cols.split(", ")]
        rows = table_rows(backup, t)
        with conn.cursor() as cur:
            cur.executemany(f"INSERT INTO {t} ({','.join(names)}) VALUES ({','.join(['%s'] * len(names))})",
                            [[r[n] for n in names] for r in rows])
a, b = _from_backup(backup), _from_postgres(url)
edges = lambda n: sorted((e.src, e.dst, e.route_id, e.time_s) for es in n.adj.values() for e in es)
assert len(a.nodes) == len(b.nodes) and edges(a) == edges(b)
assert {k: (v.lat, v.catalog_id) for k, v in a.nodes.items()} == {k: (v.lat, v.catalog_id) for k, v in b.nodes.items()}
print("OK: PostgreSQL loader == backup loader:", len(b.nodes), "nodes,", len(edges(b)), "edges")
srv.cleanup()
