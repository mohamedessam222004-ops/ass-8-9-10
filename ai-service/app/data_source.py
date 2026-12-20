"""Loads the network either from the .backup file or from a live PostgreSQL database."""
from . import config
from .graph import Network


def _from_backup(path):
    from .pgdump_reader import table_rows
    get = lambda t: table_rows(path, t)
    return Network.from_rows(get("network_nodes"), get("network_edges"), get("routes"),
                             get("transit_station_catalog"))


def _from_postgres(url):
    import psycopg
    from psycopg.rows import dict_row
    with psycopg.connect(url, row_factory=dict_row) as conn:
        q = lambda sql: conn.execute(sql).fetchall()
        nodes = q("SELECT id, station_id, name_en, transport_type FROM network_nodes")
        edges = q("SELECT id, source, target, route_id, transport_type, distance_meters, "
                  "travel_time_seconds, congestion_factor, reverse_cost, x1, y1, x2, y2 FROM network_edges")
        routes = q("SELECT id, name_en, name_ar, transport_type, base_fare FROM routes")
        try:
            catalog = q("SELECT catalog_id, mode, name_en, name_ar FROM transit_station_catalog")
        except Exception:
            catalog = []
    return Network.from_rows(nodes, edges, routes, catalog)


def load_network() -> Network:
    if config.GRAPH_SOURCE == "postgres":
        return _from_postgres(config.DATABASE_URL)
    return _from_backup(config.BACKUP_PATH)
