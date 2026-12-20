"""All tunable assumptions live here so they are visible and easy to replace with real data."""
import os

# --- data source -----------------------------------------------------------
# "backup"   -> read Abdelrahman's its_se.backup directly (no Postgres needed, good for dev/demo)
# "postgres" -> read from his live database (plain SQL, PostGIS NOT required)
GRAPH_SOURCE = os.getenv("GRAPH_SOURCE", "backup")
BACKUP_PATH = os.getenv("BACKUP_PATH", "data/its_se.backup")
DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/its_rebuild")

# --- fares (EGP per vehicle leg) --------------------------------------------
# PLACEHOLDER: same demo values as FARE_BY_TYPE in the Node booking service, because
# routes.base_fare and network_edges.cost_egp are all 0 in the current database.
# A route with base_fare > 0 overrides these automatically.
PLACEHOLDER_FARES = {"metro": 12, "monorail": 22, "lrt": 15, "brt": 15, "enr": 30, "hsr": 100}

# --- baseline time prediction (ASSUMPTIONS, not measured) ---------------------
# Average waiting time when boarding = half of the assumed headway (minutes).
ASSUMED_HEADWAY_MIN = {"metro": 5, "monorail": 8, "lrt": 12, "brt": 8, "enr": 60, "hsr": 60}
# Road-based modes slow down at peak; rail modes are not traffic dependent.
ROAD_MODES = {"brt"}
PEAK_HOURS = set(range(7, 10)) | set(range(15, 19))
PEAK_ROAD_MULTIPLIER = 1.25

# --- first/last mile (origin/destination given as a map point) ----------------
WALK_SPEED_KMH = 4.5
WALK_DETOUR_FACTOR = 1.3      # straight-line distance -> street distance
WALK_MAX_KM = 0.8             # up to this far from a station the user walks (~14 min)
MAX_ACCESS_KM = 40            # farther than this from every station -> no journey (replaces MAX_SNAP_KM)
SNAP_LIMIT = 5                # nearest station of each mode, at most this many candidates
# Beyond walking distance we assume a taxi/microbus. ALL PLACEHOLDERS, not measured data:
ROAD_SPEED_KMH = 30
ROAD_PICKUP_MIN = 5
ROAD_FARE_BASE_EGP = 15
ROAD_FARE_PER_KM_EGP = 6

# --- Egypt bounding box (rough rectangle, also covers slivers of neighbours) ---
EGYPT_LAT = (21.9, 31.7)
EGYPT_LON = (24.6, 36.9)
