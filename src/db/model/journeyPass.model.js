import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";
import { uuidPk } from "./helpers.js";

export const bookingsegmentstopmodel = sequelize.define(
  "bookingSegmentStop",
  {
    id: uuidPk(),
    bookingSegmentId: { type: DataTypes.UUID, allowNull: false, unique: true },
    boardStationId: { type: DataTypes.BIGINT, allowNull: false },
    alightStationId: { type: DataTypes.BIGINT, allowNull: false },
    boardName: { type: DataTypes.STRING(200), allowNull: false },
    alightName: { type: DataTypes.STRING(200), allowNull: false },
    plannedBoardAt: { type: DataTypes.DATE, allowNull: false },
    plannedAlightAt: { type: DataTypes.DATE, allowNull: false },
    stops: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    distanceKm: { type: DataTypes.DOUBLE, allowNull: false, defaultValue: 0 },
  },
  { tableName: "booking_segment_stops", timestamps: true }
);

export const journeypassmodel = sequelize.define(
  "journeyPass",
  {
    id: uuidPk(),
    bookingId: { type: DataTypes.UUID, allowNull: false, unique: true },
    nonce: { type: DataTypes.STRING(32), allowNull: false },
    status: { type: DataTypes.STRING(15), allowNull: false, defaultValue: "active" },
    validFrom: { type: DataTypes.DATE, allowNull: false },
    plannedEnd: { type: DataTypes.DATE, allowNull: false },
    validUntil: { type: DataTypes.DATE, allowNull: false },
    enteredAt: { type: DataTypes.DATE },
    completedAt: { type: DataTypes.DATE },
    scanCount: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  },
  { tableName: "journey_passes", timestamps: true }
);

export const journeypasslegmodel = sequelize.define(
  "journeyPassLeg",
  {
    id: uuidPk(),
    passId: { type: DataTypes.UUID, allowNull: false },
    bookingSegmentId: { type: DataTypes.UUID, allowNull: false },
    position: { type: DataTypes.INTEGER, allowNull: false },
    enteredAt: { type: DataTypes.DATE },
    exitedAt: { type: DataTypes.DATE },
    enteredBy: { type: DataTypes.UUID },
    exitedBy: { type: DataTypes.UUID },
  },
  { tableName: "journey_pass_legs", timestamps: true, indexes: [{ fields: ["passId"] }] }
);

export const journeypassscanmodel = sequelize.define(
  "journeyPassScan",
  {
    id: uuidPk(),
    passId: { type: DataTypes.UUID },
    scannedBy: { type: DataTypes.UUID, allowNull: false },
    gate: { type: DataTypes.STRING(10), allowNull: false },
    stationId: { type: DataTypes.BIGINT },
    result: { type: DataTypes.STRING(10), allowNull: false },
    reason: { type: DataTypes.STRING(40), allowNull: false },
  },
  { tableName: "journey_pass_scans", timestamps: true, updatedAt: false, indexes: [{ fields: ["passId"] }] }
);
