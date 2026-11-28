import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";
import { decimalField, uuidPk } from "./helpers.js";
import { CURRENCY } from "../../modules/config.js";

export const walletmodel = sequelize.define(
  "wallet",
  {
    id: uuidPk(),
    userId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    currency: {
      type: DataTypes.STRING(3),
      allowNull: false,
      defaultValue: CURRENCY,
    },
    balance: decimalField("balance", 12, 2, {
      allowNull: false,
      defaultValue: 0,
      validate: { min: 0 },
    }),
  },
  {
    tableName: "wallets",
    timestamps: true,
    indexes: [{ unique: true, fields: ["userId", "currency"] }],
  }
);
