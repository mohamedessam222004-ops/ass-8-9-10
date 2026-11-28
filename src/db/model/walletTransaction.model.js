import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";
import { decimalField } from "./helpers.js";
import { WalletTransactionReasonEnum, WalletTransactionTypeEnum } from "../../common/enum/payment.enum.js";

export const wallettransactionmodel = sequelize.define(
  "walletTransaction",
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    walletId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    type: {
      type: DataTypes.STRING(10),
      allowNull: false,
      validate: { isIn: [Object.values(WalletTransactionTypeEnum)] },
    },
    reason: {
      type: DataTypes.STRING(20),
      allowNull: false,
      validate: { isIn: [Object.values(WalletTransactionReasonEnum)] },
    },
    amount: decimalField("amount", 12, 2, {
      allowNull: false,
      validate: { min: 0.01 },
    }),
    balanceAfter: decimalField("balanceAfter", 12, 2, {
      allowNull: false,
      validate: { min: 0 },
    }),
    referenceType: {
      type: DataTypes.STRING(20),
    },
    referenceId: {
      type: DataTypes.STRING(100),
    },
    idempotencyKey: {
      type: DataTypes.STRING(100),
    },
    note: {
      type: DataTypes.STRING(255),
    },
  },
  {
    tableName: "wallet_transactions",
    timestamps: true,
    updatedAt: false,
    indexes: [
      { fields: ["walletId", "id"] },
      { unique: true, fields: ["walletId", "idempotencyKey"] },
    ],
  }
);
