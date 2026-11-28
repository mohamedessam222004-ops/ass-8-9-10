import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";

export const routemodel = sequelize.define(
    "route",
    {
       id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: false,
},

        nameEn: {
            type: DataTypes.STRING(200),
            field: "name_en",
            allowNull: false,
        },

        nameAr: {
            type: DataTypes.STRING(200),
            field: "name_ar",
            allowNull: false,
        },

        transportType: {
            type: DataTypes.STRING(50),
            field: "transport_type",
            allowNull: false,
        },

        fareType: {
            type: DataTypes.STRING(50),
            field: "fare_type",
            allowNull: false,
        },

        baseFare: {
            type: DataTypes.DECIMAL(10, 2),
            field: "base_fare",
            allowNull: false,
        },

        farePerKm: {
            type: DataTypes.DECIMAL(10, 2),
            field: "fare_per_km",
            allowNull: false,
        },
    },
    {
        tableName: "routes",
        timestamps: false,
    }
);
