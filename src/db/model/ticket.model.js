import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";
import { uuidPk } from "./helpers.js";
import { TicketStatusEnum } from "../../common/enum/booking.enum.js";

export const ticketmodel = sequelize.define(
  "ticket",
  {
    id: uuidPk(),
    bookingSegmentId: {
      type: DataTypes.UUID,
      allowNull: false,
      unique: true,
    },
    ticketNumber: {
      type: DataTypes.STRING(30),
      allowNull: false,
      unique: true,
    },
    status: {
      type: DataTypes.STRING(15),
      allowNull: false,
      defaultValue: TicketStatusEnum.ISSUED,
      validate: { isIn: [Object.values(TicketStatusEnum)] },
    },
    issuedAt: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
  },
  { tableName: "tickets", timestamps: true }
);
