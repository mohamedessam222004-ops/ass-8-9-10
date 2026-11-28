import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";
import { uuidPk } from "./helpers.js";
import { DevicePlatformEnum } from "../../common/enum/booking.enum.js";

export const userdevicemodel = sequelize.define(
  "userDevice",
  {
    id: uuidPk(),
    userId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    pushToken: {
      type: DataTypes.STRING(512),
      allowNull: false,
      unique: true,
      validate: { notEmpty: true },
    },
    platform: {
      type: DataTypes.STRING(10),
      allowNull: false,
      validate: { isIn: [Object.values(DevicePlatformEnum)] },
    },
  },
  {
    tableName: "user_devices",
    timestamps: true,
    indexes: [{ fields: ["userId"] }],
  }
);
