"""Deterministic fares. Never predicted by AI: a route's base_fare wins, otherwise the placeholder table."""
from . import config
from .graph import Route


def leg_fare(route: Route) -> tuple[float, str]:
    if route.mode == "transfer":
        return 0.0, "free_transfer"
    if route.base_fare > 0:
        return route.base_fare, "database"
    return float(config.PLACEHOLDER_FARES.get(route.mode, 10)), "placeholder"
