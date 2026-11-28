import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";
import { uuidPk } from "./helpers.js";

export const qrcodemodel = sequelize.define(
  "qrCode",
  {
    id: uuidPk(),
    ticketId: {
      type: DataTypes.UUID,
      allowNull: false,
      unique: true,
    },
    nonce: {
      type: DataTypes.STRING(32),
      allowNull: false,
    },
    scanCount: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    enteredAt: {
      type: DataTypes.DATE,
    },
    enteredBy: {
      type: DataTypes.UUID,
    },
    usedAt: {
      type: DataTypes.DATE,
    },
    usedBy: {
      type: DataTypes.UUID,
    },
  },
  { tableName: "ticket_qr_codes", timestamps: true }
);

export const qrscanlogmodel = sequelize.define(
  "qrScanLog",
  {
    id: uuidPk(),
    ticketId: {
      type: DataTypes.UUID,
    },
    scannedBy: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    result: {
      type: DataTypes.STRING(10),
      allowNull: false,
    },
    reason: {
      type: DataTypes.STRING(40),
      allowNull: false,
    },
  },
  {
    tableName: "ticket_qr_scan_logs",
    timestamps: true,
    updatedAt: false,
    indexes: [{ fields: ["ticketId"] }, { fields: ["createdAt"] }],
  }
);
