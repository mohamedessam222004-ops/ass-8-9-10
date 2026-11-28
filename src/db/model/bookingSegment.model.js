import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";
import { decimalField, uuidPk } from "./helpers.js";
import { SegmentStatusEnum } from "../../common/enum/booking.enum.js";

export const bookingsegmentmodel = sequelize.define(
  "bookingSegment",
  {
    id: uuidPk(),
    bookingId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
   tripId: {
    type: DataTypes.INTEGER,
    allowNull: false,
},
routeId: {
    type: DataTypes.INTEGER,
    allowNull: false,
},
    position: {
      type: DataTypes.INTEGER,
      allowNull: false,
      validate: { min: 1 },
    },
    seatNumber: {
      type: DataTypes.INTEGER,
      allowNull: false,
      validate: { min: 1 },
    },
    price: decimalField("price", 10, 2, {
      allowNull: false,
      validate: { min: 0 },
    }),
    status: {
      type: DataTypes.STRING(15),
      allowNull: false,
      defaultValue: SegmentStatusEnum.ACTIVE,
      validate: { isIn: [Object.values(SegmentStatusEnum)] },
    },
  },
  {
    tableName: "booking_segments",
    timestamps: true,
    indexes: [
      {
        name: "booking_segments_active_seat_unique",
        unique: true,
        fields: ["tripId", "seatNumber"],
        where: { status: SegmentStatusEnum.ACTIVE },
      },
      { fields: ["bookingId"] },
      { fields: ["tripId"] },
    ],
  }
);
