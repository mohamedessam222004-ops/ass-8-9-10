import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";

export const bookingstatushistorymodel = sequelize.define(
  "bookingStatusHistory",
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    bookingId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    fromStatus: {
      type: DataTypes.STRING(15),
    },
    toStatus: {
      type: DataTypes.STRING(15),
      allowNull: false,
    },
    changedBy: {
      type: DataTypes.UUID,
    },
    note: {
      type: DataTypes.STRING(255),
    },
  },
  {
    tableName: "booking_status_history",
    timestamps: true,
    updatedAt: false,
    indexes: [{ fields: ["bookingId"] }],
  }
);
