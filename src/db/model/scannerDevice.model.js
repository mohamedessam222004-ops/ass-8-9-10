import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";
import { uuidPk } from "./helpers.js";

export const scannerdevicemodel = sequelize.define(
    "scannerDevice",
    {
        id: uuidPk(),
        name: { type: DataTypes.STRING(80), allowNull: false },
        stationId: { type: DataTypes.BIGINT },
        gate: { type: DataTypes.STRING(5), allowNull: false, defaultValue: "both", validate: { isIn: [["entry", "exit", "both"]] } },
        keyHash: { type: DataTypes.STRING(64), allowNull: false },
        isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
        createdBy: { type: DataTypes.UUID, allowNull: false },
        lastSeenAt: { type: DataTypes.DATE },
        lastSyncAt: { type: DataTypes.DATE }
    },
    { tableName: "scanner_devices", timestamps: true }
);

// كل مسحة أوفلاين اترفعت (بالـ id اللي الجهاز عمله) عشان لو الجهاز بعت نفس الدفعة تاني متتنفذش مرتين
export const offlinescanmodel = sequelize.define(
    "offlineScan",
    {
        id: { type: DataTypes.UUID, primaryKey: true },
        deviceId: { type: DataTypes.UUID, allowNull: false },
        kind: { type: DataTypes.STRING(12) },
        gate: { type: DataTypes.STRING(5), allowNull: false },
        scannedAt: { type: DataTypes.DATE, allowNull: false },
        offlineResult: { type: DataTypes.STRING(10) },
        result: { type: DataTypes.STRING(10), allowNull: false },
        reason: { type: DataTypes.STRING(40) },
        conflict: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false }
    },
    { tableName: "offline_scans", timestamps: true, updatedAt: false, indexes: [{ fields: ["deviceId", "scannedAt"] }] }
);
