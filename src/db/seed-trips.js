import { sequelize } from "./connection.db.js";
import { vehiclemodel } from "./model/vehicle.model.js";
import { tripmodel } from "./model/trip.model.js";
import { TransportTypeEnum } from "../common/enum/booking.enum.js";

await sequelize.authenticate();

const [vehicle] = await vehiclemodel.findOrCreate({
  where: { number: "METRO-001" },
  defaults: {
    type: TransportTypeEnum.METRO ?? Object.values(TransportTypeEnum)[0],
    capacity: 300,
  },
});

const base = new Date();
base.setDate(base.getDate() + 1);
base.setHours(8, 0, 0, 0);

for (let i = 0; i < 3; i++) {
  const start = new Date(base.getTime() + i * 60 * 60 * 1000);
  await tripmodel.create({
    routeId: 1,
    vehicleId: vehicle.id,
    startTime: start,
    endTime: new Date(start.getTime() + 60 * 60 * 1000),
    passengerCount: 0,
    congestionLevel: "low",
  });
}

console.log("Seeded vehicle + 3 trips on route 1");
await sequelize.close();
