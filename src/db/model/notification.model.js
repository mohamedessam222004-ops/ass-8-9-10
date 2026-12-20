import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";
import { uuidPk } from "./helpers.js";

// In-app notifications (the bell): a new sign-in and every booking status change.
// title/body are English; the website builds the Arabic text from type + data.
export const notificationmodel = sequelize.define(
  "notification",
  {
    id: uuidPk(),
    userId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    type: {
      type: DataTypes.STRING(30),
      allowNull: false,
    },
    title: {
      type: DataTypes.STRING(120),
      allowNull: false,
    },
    body: {
      type: DataTypes.STRING(300),
    },
    data: {
      type: DataTypes.JSONB,
    },
    readAt: {
      type: DataTypes.DATE,
    },
  },
  {
    tableName: "user_notifications",
    timestamps: true,
    updatedAt: false,
    indexes: [{ fields: ["userId", "createdAt"] }],
  }
);
