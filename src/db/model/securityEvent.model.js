import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";
import { uuidPk } from "./helpers.js";

// سجل أمني: محاولات الدخول، قفل الحسابات، التحقق بخطوتين، تغيير الباسورد، تجاوز حد الطلبات...
// الأدمن بيشوفه من GET /admin/security/events
export const securityeventmodel = sequelize.define(
    "securityEvent",
    {
        id: uuidPk(),
        type: { type: DataTypes.STRING(40), allowNull: false },
        userId: { type: DataTypes.UUID },
        email: { type: DataTypes.STRING(254) },
        ip: { type: DataTypes.STRING(64) },
        userAgent: { type: DataTypes.STRING(300) },
        details: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} }
    },
    {
        tableName: "security_events",
        timestamps: true,
        updatedAt: false,
        indexes: [{ fields: ["type", "createdAt"] }, { fields: ["userId"] }, { fields: ["ip", "createdAt"] }]
    }
);
