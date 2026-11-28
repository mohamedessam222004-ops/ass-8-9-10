import { sequelize } from "./connection.db.js";
import { routemodel, stationmodel, tripmodel, vehiclemodel } from "./model/index.js";
import { TransportTypeEnum } from "../common/enum/index.js";

const stations = [
    ["Helwan", "Cairo", 29.8489, 31.3341],
    ["Maadi", "Cairo", 29.9602, 31.2569],
    ["Sadat", "Cairo", 30.0444, 31.2357],
    ["Ramses", "Cairo", 30.0626, 31.2467],
    ["El Marg", "Cairo", 30.1523, 31.3357],
    ["Sidi Gaber", "Alexandria", 31.2205, 29.9427],
    ["Marshal Tantawy", "Cairo", null, null],
    ["New Administrative Capital", "Cairo", null, null],
    ["Adly Mansour", "Cairo", null, null],
    ["Police Academy", "Cairo", null, null],
    ["Sun Capital", "Cairo", null, null],
    ["Ain Sokhna", "Suez", null, null],
    ["Marsa Matrouh", "Matrouh", null, null],
];

const { METRO, TRAIN, BUS, HSR, MONORAIL, BRT } = TransportTypeEnum;

const lines = [
    { from: "Helwan", to: "Sadat", type: METRO, km: 25, price: 10, vehicle: "METRO-101", capacity: 40 },
    { from: "Sadat", to: "Helwan", type: METRO, km: 25, price: 10, vehicle: "METRO-102", capacity: 40 },
    { from: "Maadi", to: "Ramses", type: METRO, km: 17, price: 8, vehicle: "METRO-201", capacity: 40 },
    { from: "Ramses", to: "Maadi", type: METRO, km: 17, price: 8, vehicle: "METRO-202", capacity: 40 },
    { from: "Helwan", to: "El Marg", type: METRO, km: 44, price: 15, vehicle: "METRO-301", capacity: 40 },
    { from: "El Marg", to: "Helwan", type: METRO, km: 44, price: 15, vehicle: "METRO-302", capacity: 40 },
    { from: "Ramses", to: "Sidi Gaber", type: TRAIN, km: 210, price: 120, vehicle: "TRAIN-401", capacity: 60 },
    { from: "Sidi Gaber", to: "Ramses", type: TRAIN, km: 210, price: 120, vehicle: "TRAIN-402", capacity: 60 },
    { from: "Ramses", to: "Maadi", type: BUS, km: 20, price: 25, vehicle: "BUS-501", capacity: 30 },
    { from: "Marshal Tantawy", to: "New Administrative Capital", type: MONORAIL, km: null, price: 22, vehicle: "MONO-601", capacity: 100 },
    { from: "New Administrative Capital", to: "Marshal Tantawy", type: MONORAIL, km: null, price: 22, vehicle: "MONO-602", capacity: 100 },
    { from: "Adly Mansour", to: "Police Academy", type: BRT, km: 35, price: 15, vehicle: "BRT-701", capacity: 60 },
    { from: "Police Academy", to: "Adly Mansour", type: BRT, km: 35, price: 15, vehicle: "BRT-702", capacity: 60 },
    { from: "Marshal Tantawy", to: "Sun Capital", type: BRT, km: 40, price: 15, vehicle: "BRT-703", capacity: 60 },
    { from: "Ain Sokhna", to: "Marsa Matrouh", type: HSR, km: 670, price: 450, vehicle: "HSR-801", capacity: 200 },
    { from: "Marsa Matrouh", to: "Ain Sokhna", type: HSR, km: 670, price: 450, vehicle: "HSR-802", capacity: 200 },
];

const DAYS_AHEAD = 5;
const DEPARTURE_HOURS_UTC = [6, 10, 15];

await sequelize.authenticate();
if (process.env.ALLOW_LEGACY_DEMO_SEED !== "true") {
    throw new Error(
        "Legacy demo seed is disabled for the teammate database. " +
        "It targets the old stations/routes/trips schema. Set ALLOW_LEGACY_DEMO_SEED=true only on a disposable legacy database."
    );
}

const stationByName = {};
for (const [name, city, latitude, longitude] of stations) {
    const [station] = await stationmodel.findOrCreate({
        where: { name, city },
        defaults: { latitude, longitude },
    });
    stationByName[name] = station;
}

const now = new Date();
let createdTrips = 0;

for (const line of lines) {
    const [route] = await routemodel.findOrCreate({
        where: {
            startStationId: stationByName[line.from].id,
            endStationId: stationByName[line.to].id,
            transportType: line.type,
        },
        defaults: { distanceKm: line.km },
    });

    const [vehicle] = await vehiclemodel.findOrCreate({
        where: { number: line.vehicle },
        defaults: { type: line.type, capacity: line.capacity },
    });

    for (let day = 0; day < DAYS_AHEAD; day++) {
        for (const hour of DEPARTURE_HOURS_UTC) {
            const departureTime = new Date(
                Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + day, hour)
            );
            if (departureTime <= now) continue;

            const [, created] = await tripmodel.findOrCreate({
                where: { vehicleId: vehicle.id, routeId: route.id, departureTime },
                defaults: { pricePerSeat: line.price },
            });
            if (created) createdTrips++;
        }
    }
}

console.log(`Seed done: ${stations.length} stations, ${lines.length} routes, ${createdTrips} new trips`);
await sequelize.close();
