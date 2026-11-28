import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";
import { uuidPk } from "./helpers.js";

export const passwordresetmodel = sequelize.define(
  "passwordReset",
  {
    id: uuidPk(),
    userId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    tokenHash: {
      type: DataTypes.STRING(64),
      allowNull: false,
      unique: true,
    },
    expiresAt: {
      type: DataTypes.DATE,
      allowNull: false,
    },
    usedAt: {
      type: DataTypes.DATE,
    },
  },
  {
    tableName: "password_resets",
    timestamps: true,
    indexes: [{ fields: ["userId"] }],
  }
);
