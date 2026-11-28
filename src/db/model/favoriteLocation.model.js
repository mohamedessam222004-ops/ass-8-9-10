import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";
import { uuidPk } from "./helpers.js";

export const favoritelocationmodel = sequelize.define(
    "favoriteLocation",
    {
        id: uuidPk(),
        userId: { type: DataTypes.UUID, allowNull: false },
        label: { type: DataTypes.STRING(40), allowNull: false, validate: { len: [1, 40] } },
        name: { type: DataTypes.STRING(120), allowNull: false },
        latitude: { type: DataTypes.DOUBLE, validate: { min: -90, max: 90 } },
        longitude: { type: DataTypes.DOUBLE, validate: { min: -180, max: 180 } },
        stationId: { type: DataTypes.BIGINT }
    },
    {
        tableName: "favorite_locations",
        timestamps: true,
        indexes: [{ unique: true, fields: ["userId", "label"] }]
    }
);
