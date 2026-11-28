
import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";


export const tripmodel = sequelize.define(
    "trip",
    {
        id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
        },
        routeId: {
            type: DataTypes.INTEGER,
            field: "route_id",
            allowNull: false,
        },

        vehicleId: {
            type: DataTypes.INTEGER,
            field: "vehicle_id",
            allowNull: true,
        },

startTime: {
    type: DataTypes.DATE,
    field: "start_time",
    allowNull: false,
},

endTime: {
    type: DataTypes.DATE,
    field: "end_time",
    allowNull: true,
},



        passengerCount: {
            type: DataTypes.INTEGER,
            field: "passenger_count",
            allowNull: true,
        },

        congestionLevel: {
            type: DataTypes.STRING(50),
            field: "congestion_level",
            allowNull: true,
        },
    },
    {
        tableName: "trips",
        timestamps: false,
    }
);
