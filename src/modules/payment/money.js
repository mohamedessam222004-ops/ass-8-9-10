import { BadRequestExeption } from "../../common/exceptions/error.exceptions.js";

export const toCents = (value) => Math.round(Number(value) * 100);
export const fromCents = (cents) => cents / 100;

export const parseAmountToCents = (value, { min, max, label = "amount" } = {}) => {
    if (typeof value !== "number" || !Number.isFinite(value)) {
        throw BadRequestExeption(`${label} must be a number`);
    }

    const cents = Math.round(value * 100);
    if (Math.abs(value * 100 - cents) > 1e-6) throw BadRequestExeption(`${label} can have at most 2 decimal places`);
    if (cents <= 0) throw BadRequestExeption(`${label} must be greater than 0`);
    if (min !== undefined && cents < Math.round(min * 100)) throw BadRequestExeption(`${label} must be at least ${min}`);
    if (max !== undefined && cents > Math.round(max * 100)) throw BadRequestExeption(`${label} must be at most ${max}`);

    return cents;
};
