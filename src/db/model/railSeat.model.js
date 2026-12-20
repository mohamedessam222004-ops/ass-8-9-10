import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";
import { uuidPk } from "./helpers.js";

// One reserved seat (or sleeper berth) on an ENR train run. A seat is taken only between the stops it was
// sold for, so the same seat can be sold again for another part of the route.
export const railseatmodel = sequelize.define(
  "railSeat",
  {
    id: uuidPk(),
    bookingId: { type: DataTypes.UUID, allowNull: false },
    bookingSegmentId: { type: DataTypes.UUID },
    direction: { type: DataTypes.STRING(10), allowNull: false, defaultValue: "outbound" }, // outbound | return
    trainNumber: { type: DataTypes.STRING(10), allowNull: false },
    trainType: { type: DataTypes.STRING(20), allowNull: false },
    runDate: { type: DataTypes.DATEONLY, allowNull: false },   // the day the train leaves its first station
    travelDate: { type: DataTypes.DATEONLY, allowNull: false }, // the day the passenger boards
    classCode: { type: DataTypes.STRING(15), allowNull: false },
    coach: { type: DataTypes.INTEGER, allowNull: false },
    seat: { type: DataTypes.INTEGER, allowNull: false },
    fromCode: { type: DataTypes.STRING(5), allowNull: false },
    toCode: { type: DataTypes.STRING(5), allowNull: false },
    fromIndex: { type: DataTypes.INTEGER, allowNull: false },
    toIndex: { type: DataTypes.INTEGER, allowNull: false },
    price: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
  },
  {
    tableName: "rail_seats",
    timestamps: true,
    indexes: [{ fields: ["trainNumber", "runDate"] }, { fields: ["bookingId"] }],
  }
);
