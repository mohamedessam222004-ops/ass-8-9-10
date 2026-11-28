import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";
import { decimalField, uuidPk } from "./helpers.js";
import { PaymentSourceEnum, PaymentStatusEnum } from "../../common/enum/payment.enum.js";

export const paymentmodel = sequelize.define(
  "payment",
  {
    id: uuidPk(),
    bookingId: {
      type: DataTypes.UUID,
      allowNull: false,
      unique: true,
    },
    userId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    amount: decimalField("amount", 10, 2, {
      allowNull: false,
      validate: { min: 0 },
    }),
    currency: {
      type: DataTypes.STRING(3),
      allowNull: false,
    },
    status: {
      type: DataTypes.STRING(15),
      allowNull: false,
      defaultValue: PaymentStatusEnum.PENDING,
      validate: { isIn: [Object.values(PaymentStatusEnum)] },
    },
    source: {
      type: DataTypes.STRING(10),
      allowNull: false,
      validate: { isIn: [Object.values(PaymentSourceEnum)] },
    },
    paymentMethodId: {
      type: DataTypes.UUID,
      allowNull: true,
    },
    methodLabel: {
      type: DataTypes.STRING(60),
    },
    gatewayRef: {
      type: DataTypes.STRING(100),
    },
    failureReason: {
      type: DataTypes.STRING(100),
    },
    attempts: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    paidAt: {
      type: DataTypes.DATE,
    },
    refundedAt: {
      type: DataTypes.DATE,
    },
  },
  {
    tableName: "payments",
    timestamps: true,
    indexes: [{ fields: ["userId", "createdAt"] }, { fields: ["status"] }],
  }
);
