import { DataTypes } from "sequelize";

export const uuidPk = () => ({
  type: DataTypes.UUID,
  defaultValue: DataTypes.UUIDV4,
  primaryKey: true,
});

export const decimalField = (name, precision, scale, options = {}) => ({
  type: DataTypes.DECIMAL(precision, scale),
  get() {
    const value = this.getDataValue(name);
    return value === null || value === undefined ? value : Number(value);
  },
  ...options,
});
