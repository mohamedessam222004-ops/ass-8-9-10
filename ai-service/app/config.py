import os

GRAPH_SOURCE = os.getenv("GRAPH_SOURCE", "backup")
BACKUP_PATH = os.getenv("BACKUP_PATH", "data/its_se.backup")
DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/its_rebuild")

PLACEHOLDER_FARES = {"metro": 12, "monorail": 22, "lrt": 15, "brt": 15, "enr": 30, "hsr": 100}

ASSUMED_HEADWAY_MIN = {"metro": 5, "monorail": 8, "lrt": 12, "brt": 8, "enr": 60, "hsr": 60}
ROAD_MODES = {"brt"}
PEAK_HOURS = set(range(7, 10)) | set(range(15, 19))
PEAK_ROAD_MULTIPLIER = 1.25

WALK_SPEED_KMH = 4.5
WALK_DETOUR_FACTOR = 1.3
WALK_MAX_KM = 0.8
MAX_ACCESS_KM = 40
SNAP_LIMIT = 5
ROAD_SPEED_KMH = 30
ROAD_PICKUP_MIN = 5
ROAD_FARE_BASE_EGP = 15
ROAD_FARE_PER_KM_EGP = 6

EGYPT_LAT = (21.9, 31.7)
EGYPT_LON = (24.6, 36.9)

