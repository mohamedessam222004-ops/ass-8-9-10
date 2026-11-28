import { passengermodel } from "../../db/model/index.js";

export const ensurePassenger = async (userId, options = {}) => {
    const existing = await passengermodel.findOne({ where: { userId }, ...options });
    if (existing) return existing;

    try {
        return await passengermodel.create({ userId }, options.transaction ? { transaction: options.transaction } : {});
    } catch (error) {
        if (error.name === "SequelizeUniqueConstraintError") {
            return await passengermodel.findOne({ where: { userId }, ...options });
        }
        throw error;
    }
};
