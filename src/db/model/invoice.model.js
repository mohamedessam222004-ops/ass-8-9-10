import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";
import { decimalField, uuidPk } from "./helpers.js";
import { InvoiceStatusEnum } from "../../common/enum/payment.enum.js";

export const invoicemodel = sequelize.define(
  "invoice",
  {
    id: uuidPk(),
    invoiceNumber: {
      type: DataTypes.STRING(30),
      allowNull: false,
      unique: true,
    },
    paymentId: {
      type: DataTypes.UUID,
      allowNull: false,
      unique: true,
    },
    bookingId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    userId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    totalAmount: decimalField("totalAmount", 10, 2, {
      allowNull: false,
      validate: { min: 0 },
    }),
    currency: {
      type: DataTypes.STRING(3),
      allowNull: false,
    },
    status: {
      type: DataTypes.STRING(10),
      allowNull: false,
      defaultValue: InvoiceStatusEnum.ISSUED,
      validate: { isIn: [Object.values(InvoiceStatusEnum)] },
    },
    issuedAt: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
    items: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: [],
    },
    billedTo: {
      type: DataTypes.JSONB,
    },
  },
  {
    tableName: "invoices",
    timestamps: true,
    indexes: [{ fields: ["userId", "issuedAt"] }],
  }
);
