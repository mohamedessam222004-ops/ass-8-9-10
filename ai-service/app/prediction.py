"""Travel-time prediction. Currently a schedule-based BASELINE (no learned model: the database has no
historical trips/telemetry yet). Replace BaselinePredictor with a trained model that has the same two
methods once segment_travel_history exists."""
from datetime import datetime
from . import config
from .graph import Edge


class BaselinePredictor:
    name = "baseline_schedule"

    def edge_seconds(self, edge: Edge, depart: datetime) -> float:
        t = edge.time_s * edge.congestion
        if edge.mode in config.ROAD_MODES and depart.hour in config.PEAK_HOURS:
            t *= config.PEAK_ROAD_MULTIPLIER
        return t

    def wait_minutes(self, mode: str, depart: datetime) -> float:
        return config.ASSUMED_HEADWAY_MIN.get(mode, 10) / 2
