import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";
import { TransportTypeEnum, VehicleStatusEnum } from "../../common/enum/booking.enum.js";

export const vehiclemodel = sequelize.define(
  "vehicle",
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    type: {
      field: "transport_type",
      type: DataTypes.STRING(50),
      allowNull: false,
      validate: { isIn: [Object.values(TransportTypeEnum)] },
    },
    number: {
      field: "plate_number",
      type: DataTypes.STRING(50),
      allowNull: false,
      unique: true,
      validate: { notEmpty: true },
    },
    capacity: {
      type: DataTypes.INTEGER,
      allowNull: false,
      validate: { min: 1 },
    },
    status: {
      type: DataTypes.STRING(15),
      allowNull: false,
      defaultValue: VehicleStatusEnum.ACTIVE,
      validate: { isIn: [Object.values(VehicleStatusEnum)] },
    },
  },
  { tableName: "vehicles", timestamps: false }
);
