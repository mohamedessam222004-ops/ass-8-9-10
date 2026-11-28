import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";
import { uuidPk } from "./helpers.js";

export const tripreviewmodel = sequelize.define(
    "tripReview",
    {
        id: uuidPk(),
        userId: { type: DataTypes.UUID, allowNull: false },
        bookingId: { type: DataTypes.UUID, allowNull: false, unique: true },
        rating: { type: DataTypes.INTEGER, allowNull: false, validate: { min: 1, max: 5 } },
        comment: { type: DataTypes.TEXT, validate: { len: [0, 1000] } }
    },
    {
        tableName: "trip_reviews",
        timestamps: true,
        indexes: [{ fields: ["userId"] }, { fields: ["rating"] }]
    }
);
