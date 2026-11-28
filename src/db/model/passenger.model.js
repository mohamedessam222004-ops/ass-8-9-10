import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";
import { uuidPk } from "./helpers.js";

export const passengermodel = sequelize.define(
    "passenger",
    {
        id: uuidPk(),

        userId: {
            type: DataTypes.UUID,
            allowNull: false,
            unique: true,
        },

        loyaltyPoints: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0,
            validate: { min: 0 },
        },

        preferredLanguage: {
            type: DataTypes.STRING(5),
            allowNull: false,
            defaultValue: "ar",
            validate: { isIn: [["ar", "en"]] },
        },
    },
    {
        tableName: "passengers",
        timestamps: true,
    }
);
