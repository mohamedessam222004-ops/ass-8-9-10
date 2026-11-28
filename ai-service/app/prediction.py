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

