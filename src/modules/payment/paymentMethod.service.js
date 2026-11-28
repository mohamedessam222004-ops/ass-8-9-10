import { sequelize } from "../../db/connection.db.js";
import { paymentmethodmodel, usermodel } from "../../db/model/index.js";
import { PaymentMethodTypeEnum } from "../../common/enum/index.js";
import { BadRequestExeption, conflictExeption, NotfoundExeption } from "../../common/exceptions/error.exceptions.js";
import { isUuid } from "../../common/utils/validators.js";
import { MAX_PAYMENT_METHODS } from "../config.js";
import { attachTokenWithGateway } from "./gateway/index.js";

export const methodLabel = (method) => `${method.provider} **** ${method.last4 ?? ""}`.trim();

const isExpired = (method) => {
    if (method.type !== PaymentMethodTypeEnum.CARD || !method.expYear || !method.expMonth) return false;

    const now = new Date();
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth() + 1;
    return method.expYear < year || (method.expYear === year && method.expMonth < month);
};

export const getUsableMethod = async (userId, methodId, { transaction } = {}) => {
    const method = await paymentmethodmodel.findOne({ where: { id: methodId, userId }, transaction });
    if (!method) throw NotfoundExeption("Payment method not found");
    if (isExpired(method)) throw BadRequestExeption("Payment method has expired");
    return method;
};

const lockUser = (userId, transaction) =>
    usermodel.findByPk(userId, { transaction, lock: transaction.LOCK.UPDATE });

export const listPaymentMethods = async (user) =>
    await paymentmethodmodel.findAll({
        where: { userId: user.id },
        order: [["isDefault", "DESC"], ["createdAt", "DESC"]]
    });

export const addPaymentMethod = async (user, body = {}) => {
    const { token, isDefault } = body ?? {};

    if (typeof token !== "string" || !token.trim() || token.length > 255) {
        throw BadRequestExeption("token is required");
    }
    if (isDefault !== undefined && typeof isDefault !== "boolean") {
        throw BadRequestExeption("isDefault must be true or false");
    }

    const attached = await attachTokenWithGateway(token.trim());
    if (!attached.ok) throw BadRequestExeption(`Payment method rejected: ${attached.reason}`);

    try {
        return await sequelize.transaction(async (transaction) => {
            await lockUser(user.id, transaction);

            const count = await paymentmethodmodel.count({ where: { userId: user.id }, transaction });
            if (count >= MAX_PAYMENT_METHODS) {
                throw conflictExeption(`You can save at most ${MAX_PAYMENT_METHODS} payment methods`);
            }

            const duplicate = await paymentmethodmodel.findOne({
                where: { userId: user.id, gatewayToken: attached.gatewayToken },
                transaction
            });
            if (duplicate) throw conflictExeption("This payment method is already saved");

            const makeDefault = isDefault === true || count === 0;
            if (makeDefault) {
                await paymentmethodmodel.update(
                    { isDefault: false },
                    { where: { userId: user.id, isDefault: true }, transaction }
                );
            }

            return await paymentmethodmodel.create(
                {
                    userId: user.id,
                    type: attached.type,
                    provider: attached.provider,
                    last4: attached.last4,
                    expMonth: attached.expMonth ?? null,
                    expYear: attached.expYear ?? null,
                    gatewayToken: attached.gatewayToken,
                    isDefault: makeDefault
                },
                { transaction }
            );
        });
    } catch (error) {
        if (error.name === "SequelizeUniqueConstraintError") {
            throw conflictExeption("This payment method is already saved");
        }
        throw error;
    }
};

export const setDefaultPaymentMethod = async (user, methodId) => {
    if (!isUuid(methodId)) throw BadRequestExeption("invalid payment method id");

    return await sequelize.transaction(async (transaction) => {
        await lockUser(user.id, transaction);

        const method = await paymentmethodmodel.findOne({ where: { id: methodId, userId: user.id }, transaction });
        if (!method) throw NotfoundExeption("Payment method not found");

        await paymentmethodmodel.update(
            { isDefault: false },
            { where: { userId: user.id, isDefault: true }, transaction }
        );
        method.isDefault = true;
        await method.save({ transaction });

        return method;
    });
};

export const removePaymentMethod = async (user, methodId) => {
    if (!isUuid(methodId)) throw BadRequestExeption("invalid payment method id");

    await sequelize.transaction(async (transaction) => {
        await lockUser(user.id, transaction);

        const method = await paymentmethodmodel.findOne({ where: { id: methodId, userId: user.id }, transaction });
        if (!method) throw NotfoundExeption("Payment method not found");

        const wasDefault = method.isDefault;
        await method.destroy({ transaction });

        if (wasDefault) {
            const next = await paymentmethodmodel.findOne({
                where: { userId: user.id },
                order: [["createdAt", "DESC"]],
                transaction
            });
            if (next) {
                next.isDefault = true;
                await next.save({ transaction });
            }
        }
    });

    return { removed: true };
};
