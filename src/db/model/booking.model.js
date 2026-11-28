import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";
import { decimalField, uuidPk } from "./helpers.js";
import { BookingStatusEnum } from "../../common/enum/booking.enum.js";

export const bookingmodel = sequelize.define(
  "booking",
  {
    id: uuidPk(),
    passengerId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    status: {
      type: DataTypes.STRING(15),
      allowNull: false,
      defaultValue: BookingStatusEnum.PENDING,
      validate: { isIn: [Object.values(BookingStatusEnum)] },
    },
    totalCost: decimalField("totalCost", 10, 2, {
      allowNull: false,
      defaultValue: 0,
      validate: { min: 0 },
    }),
    expiresAt: {
      type: DataTypes.DATE,
    },
    proposalJti: {
      type: DataTypes.STRING(64),
    },
  },
  {
    tableName: "bookings",
    timestamps: true,
    indexes: [{ fields: ["passengerId", "createdAt"] }, { fields: ["status", "expiresAt"] }],
  }
);
