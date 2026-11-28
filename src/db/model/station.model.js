import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";

export const stationmodel = sequelize.define(
  "transitStationCatalog",
  {
    id: { type: DataTypes.BIGINT, primaryKey: true, field: "catalog_id" },
    mode: { type: DataTypes.STRING, allowNull: false },
    line: { type: DataTypes.STRING, allowNull: false },
    branch: { type: DataTypes.STRING, allowNull: true },
    sequence: { type: DataTypes.INTEGER, allowNull: true, field: "seq" },
    name: { type: DataTypes.STRING, allowNull: false, field: "name_en" },
    nameAr: { type: DataTypes.STRING, allowNull: true, field: "name_ar" },
    status: { type: DataTypes.STRING, allowNull: true },
    interchangeWith: { type: DataTypes.TEXT, allowNull: true, field: "interchange_with" },
    notes: { type: DataTypes.TEXT, allowNull: true },
    latitude: { type: DataTypes.DOUBLE, allowNull: true },
    longitude: { type: DataTypes.DOUBLE, allowNull: true },
    coordinateSource: { type: DataTypes.TEXT, allowNull: true, field: "coordinate_source" },
    coordinateAccuracyM: { type: DataTypes.INTEGER, allowNull: true, field: "coordinate_accuracy_m" }
  },
  {
    tableName: "transit_station_catalog",
    timestamps: false,
    underscored: true
  }
);
