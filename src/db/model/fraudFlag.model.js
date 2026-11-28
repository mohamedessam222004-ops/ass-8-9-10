import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";
import { uuidPk } from "./helpers.js";

export const fraudflagmodel = sequelize.define(
    "fraudFlag",
    {
        id: uuidPk(),
        userId: { type: DataTypes.UUID },
        rule: { type: DataTypes.STRING(40), allowNull: false },
        severity: { type: DataTypes.STRING(10), allowNull: false, validate: { isIn: [["low", "medium", "high"]] } },
        score: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
        details: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
        dedupeKey: { type: DataTypes.STRING(160), allowNull: false, unique: true },
        status: { type: DataTypes.STRING(12), allowNull: false, defaultValue: "open", validate: { isIn: [["open", "reviewed", "dismissed", "actioned"]] } },
        reviewedBy: { type: DataTypes.UUID },
        reviewedAt: { type: DataTypes.DATE },
        note: { type: DataTypes.STRING(500) }
    },
    { tableName: "fraud_flags", timestamps: true, indexes: [{ fields: ["status", "createdAt"] }, { fields: ["userId"] }] }
);
