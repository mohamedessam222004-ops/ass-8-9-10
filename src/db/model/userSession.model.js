import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";
import { uuidPk } from "./helpers.js";

export const usersessionmodel = sequelize.define(
  "userSession",
  {
    id: uuidPk(),
    userId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    deviceInfo: {
      type: DataTypes.TEXT,
    },
    expiresAt: {
      type: DataTypes.DATE,
      allowNull: false,
    },
    revokedAt: {
      type: DataTypes.DATE,
    },
    refreshJti: {
      type: DataTypes.STRING(64),
    },
    lastUsedAt: {
      type: DataTypes.DATE,
    },
    // الجلسة اتعملت بعد التحقق بخطوتين (لازم للأدمن)
    mfa: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
  },
  {
    tableName: "user_sessions",
    timestamps: true,
    indexes: [{ fields: ["userId"] }],
  }
);
