from __future__ import annotations
from datetime import datetime
from pydantic import BaseModel, Field, model_validator
from . import config


class Place(BaseModel):
    node_id: int | None = None
    catalog_id: int | None = None      # station id used by the Node booking app (transit_station_catalog)
    name: str | None = None            # English or Arabic, e.g. "Helwan"
    mode: str | None = None            # optional filter for `name`, e.g. "metro"
    lat: float | None = None
    lon: float | None = None

    @model_validator(mode="after")
    def _one_way(self):
        has_coord = self.lat is not None and self.lon is not None
        if has_coord and not (config.EGYPT_LAT[0] <= self.lat <= config.EGYPT_LAT[1]
                              and config.EGYPT_LON[0] <= self.lon <= config.EGYPT_LON[1]):
            raise ValueError("The point is outside Egypt")
        if not (self.node_id or self.catalog_id or self.name or has_coord):
            raise ValueError("Give node_id, catalog_id, name, or lat+lon")
        return self


class Preferences(BaseModel):
    time_weight: float = Field(0.5, ge=0)
    cost_weight: float = Field(0.3, ge=0)
    transfer_weight: float = Field(0.2, ge=0)
    distance_weight: float = Field(0.0, ge=0)
    max_transfers: int | None = Field(None, ge=0)
    max_walking_minutes: float | None = Field(15, ge=0)
    preferred_modes: list[str] = []
    avoided_modes: list[str] = []


class RecommendRequest(BaseModel):
    origin: Place
    destination: Place
    departure_time: datetime | None = None
    preferences: Preferences = Preferences()
    max_candidates: int = Field(6, ge=1, le=12)
    user_id: str | None = None         # reserved for future learned personalisation
