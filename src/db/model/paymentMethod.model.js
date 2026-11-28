import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";
import { uuidPk } from "./helpers.js";
import { PaymentMethodTypeEnum, PaymentProviderEnum } from "../../common/enum/payment.enum.js";

export const paymentmethodmodel = sequelize.define(
  "paymentMethod",
  {
    id: uuidPk(),
    userId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    type: {
      type: DataTypes.STRING(15),
      allowNull: false,
      validate: { isIn: [Object.values(PaymentMethodTypeEnum)] },
    },
    provider: {
      type: DataTypes.STRING(20),
      allowNull: false,
      validate: { isIn: [Object.values(PaymentProviderEnum)] },
    },
    last4: {
      type: DataTypes.STRING(4),
    },
    expMonth: {
      type: DataTypes.INTEGER,
      validate: { min: 1, max: 12 },
    },
    expYear: {
      type: DataTypes.INTEGER,
    },
    gatewayToken: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },
    isDefault: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
  },
  {
    tableName: "payment_methods",
    timestamps: true,
    indexes: [
      { unique: true, fields: ["userId", "gatewayToken"] },
      {
        name: "payment_methods_one_default_per_user",
        unique: true,
        fields: ["userId"],
        where: { isDefault: true },
      },
    ],
  }
);

paymentmethodmodel.prototype.toJSON = function () {
  const values = { ...this.get({ plain: true }) };
  delete values.gatewayToken;
  values.label = `${values.provider} **** ${values.last4 ?? ""}`.trim();
  return values;
};
