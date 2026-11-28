# ITS backend compatibility patch (Phase 1)

This archive contains the supplied `src/` tree with a limited, safety-first compatibility patch for the teammate PostgreSQL schema.

## Changes made
1. `db/connection.db.js`
   - Removed automatic `sequelize.sync()` from startup.
   - Removed the unsafe startup `ALTER TABLE users ... isActive` mutation.
   - Added a clear error when `DB_URI` is missing.
   - Startup now authenticates only and starts the HTTP server once.

2. `db/model/station.model.js`
   - Maps the existing `transit_station_catalog` table and its real column names.
   - Exposes `catalog_id` as the application property `id`, and `name_en` as `name`.
   - Includes Arabic name, mode, line, sequence, status, and coordinates.

3. `modules/booking/booking.service.js`
   - Reworked `listStations()` to query the real catalog and search English/Arabic names, mode, and line.

4. `db/model/associations.js`
   - Removed the incorrect direct station-to-route associations. The supplied SQL checks showed only 30/182 `route_stations.station_id` values match `transit_station_catalog.catalog_id`. No direct association is safe until the missing 152 IDs are mapped.

5. `db/seed.js`
   - Disabled the old demo seed by default because it targets a different schema and can create misleading data. It now requires an explicit `ALLOW_LEGACY_DEMO_SEED=true` opt-in.

6. `main.js`
   - Removed the duplicate `app.listen()` call; the database bootstrap owns server startup.

## Important: not yet a complete backend migration
The existing booking/trip/route/user models and most service logic still target the old schema. For example:
- Existing code assumes UUIDs, while `users`, `routes`, `trips`, `vehicles`, `bookings`, `booking_segments`, and `tickets` use integer IDs.
- Existing trip logic expects `departureTime`, `status`, and `pricePerSeat`; the supplied `trips` table instead has `start_time`, `end_time`, `passenger_count`, and `congestion_level`.
- Existing booking logic expects `trip_id`, `seat_number`, `price`, `position`, `expires_at`, and other fields not present in the supplied `booking_segments` / `bookings` schema.
- `route_stations.station_id` is not reliably mapped to `transit_station_catalog.catalog_id`.

Therefore this patch safely enables DB authentication and aligns the stations listing endpoint, but trip search, booking, confirmation, cancellation, auth, and other APIs must not be considered compatible yet. Do not point a production/shared environment at those APIs until the remaining models/services are migrated and tested.

## Validation
All JavaScript files passed `node --check` with Node.js 22 in the editing environment. This checks syntax only, not database integration or API behavior.

## Next migration phase
Need a confirmed station-ID mapping/source, then migrate the models to the actual integer/snake_case schema and rewrite trip/booking flows around the actual columns and business rules. No schema changes were applied to the teammate database.
