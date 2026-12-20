import { Op, fn, col } from "sequelize";
import { assertProfileComplete } from "../user/profile.service.js";
import { sequelize } from "../../db/connection.db.js";
import { bookingmodel, passengermodel, paymentmodel } from "../../db/model/index.js";
import {
    BookingStatusEnum,
    PaymentSourceEnum,
    PaymentStatusEnum,
    RoleEnum,
    WalletTransactionReasonEnum,
    WalletTransactionTypeEnum
} from "../../common/enum/index.js";
import {
    BadRequestExeption,
    conflictExeption,
    NotfoundExeption,
    paymentRequiredExeption
} from "../../common/exceptions/error.exceptions.js";
import { isUuid, parsePagination } from "../../common/utils/validators.js";
import { CURRENCY, PAYMENT_MAX_ATTEMPTS } from "../config.js";
import { confirmBookingInTransaction, expireStaleBookings, getBooking } from "../booking/booking.service.js";
import { chargeWithGateway, safeGatewayRefund } from "./gateway/index.js";
import { createInvoice } from "./invoice.service.js";
import { fromCents, toCents } from "./money.js";
import { getUsableMethod, methodLabel } from "./paymentMethod.service.js";
import { InsufficientFundsError, applyWalletChange, getOrCreateWallet } from "./wallet.core.js";

const reject = (reason, extra = {}) =>
    paymentRequiredExeption(`Payment rejected: ${reason}`, { isses: { reason, ...extra } });

export const payBooking = async (user, bookingId, body = {}) => {
    await assertProfileComplete(user);
    if (!isUuid(bookingId)) throw BadRequestExeption("invalid booking id");

    const { source, paymentMethodId } = body ?? {};
    if (source !== undefined && !Object.values(PaymentSourceEnum).includes(source)) {
        throw BadRequestExeption(`source must be one of: ${Object.values(PaymentSourceEnum).join(", ")}`);
    }
    if (source === PaymentSourceEnum.METHOD && !isUuid(paymentMethodId)) {
        throw BadRequestExeption("paymentMethodId is required when source is method");
    }

    await expireStaleBookings();

    const passenger = await passengermodel.findOne({ where: { userId: user.id } });

    const outcome = await sequelize.transaction(async (transaction) => {
        const booking = await bookingmodel.findByPk(bookingId, { transaction, lock: transaction.LOCK.UPDATE });
        if (!booking || !passenger || booking.passengerId !== passenger.id) throw NotfoundExeption("Booking not found");
        if (booking.status !== BookingStatusEnum.PENDING) {
            throw conflictExeption(`A ${booking.status} booking cannot be paid`);
        }
        if (booking.expiresAt && booking.expiresAt <= new Date()) {
            throw conflictExeption("Booking hold has expired, please book again");
        }

        const cents = toCents(booking.totalCost);
        if (cents > 0 && !source) throw BadRequestExeption("source is required (wallet or method)");

        let payment = await paymentmodel.findOne({ where: { bookingId }, transaction, lock: transaction.LOCK.UPDATE });
        if (payment?.status === PaymentStatusEnum.APPROVED) throw conflictExeption("Booking is already paid");
        if (!payment) {
            payment = await paymentmodel.create(
                {
                    bookingId,
                    userId: user.id,
                    amount: booking.totalCost,
                    currency: CURRENCY,
                    source: source ?? PaymentSourceEnum.WALLET
                },
                { transaction }
            );
        }

        let gatewayCharge = null;
        const finish = async (label) => {
            payment.status = PaymentStatusEnum.APPROVED;
            payment.source = source ?? PaymentSourceEnum.WALLET;
            payment.methodLabel = label;
            payment.failureReason = null;
            payment.paidAt = new Date();
            await payment.save({ transaction });

            await confirmBookingInTransaction({ bookingId, changedBy: user.id, note: "Payment received", transaction });
            await createInvoice({ payment, user, transaction });
        };

        try {
            if (cents === 0) {
                await finish("free");
            } else if (source === PaymentSourceEnum.WALLET) {
                const wallet = await getOrCreateWallet(user.id, { transaction, lock: true });
                try {
                    await applyWalletChange({
                        wallet,
                        type: WalletTransactionTypeEnum.DEBIT,
                        cents,
                        reason: WalletTransactionReasonEnum.BOOKING_PAYMENT,
                        referenceType: "payment",
                        referenceId: payment.id,
                        transaction
                    });
                } catch (error) {
                    if (error instanceof InsufficientFundsError) return { rejected: "insufficient_wallet_balance" };
                    throw error;
                }
                await finish("wallet");
            } else {
                if (payment.attempts >= PAYMENT_MAX_ATTEMPTS) {
                    throw conflictExeption("Too many failed payment attempts for this booking");
                }
                const method = await getUsableMethod(user.id, paymentMethodId, { transaction });

                payment.paymentMethodId = method.id;
                payment.attempts += 1;
                const charge = await chargeWithGateway({
                    amount: fromCents(cents),
                    currency: payment.currency,
                    gatewayToken: method.gatewayToken,
                    reference: `payment:${payment.id}:${payment.attempts}`
                });
                if (!charge.approved) {
                    payment.status = PaymentStatusEnum.REJECTED;
                    payment.failureReason = charge.reason;
                    await payment.save({ transaction });
                    return { rejected: charge.reason, attempts: payment.attempts };
                }
                gatewayCharge = charge;
                payment.gatewayRef = charge.gatewayRef;
                await finish(methodLabel(method));
            }
        } catch (error) {
            if (gatewayCharge) {
                await safeGatewayRefund({
                    gatewayRef: gatewayCharge.gatewayRef,
                    amount: fromCents(cents),
                    reference: `payment-rollback:${payment.id}`,
                    reason: "transaction_failed"
                });
            }
            throw error;
        }

        return { paymentId: payment.id };
    });

    if (outcome.rejected) {
        throw reject(outcome.rejected, { retryable: true, ...(outcome.attempts && { attempts: outcome.attempts }) });
    }

    return {
        payment: await paymentmodel.findByPk(outcome.paymentId),
        booking: await getBooking(user, bookingId)
    };
};

export const listPayments = async (user, query = {}) => {
    const { page, limit, offset } = parsePagination(query);
    const { rows, count } = await paymentmodel.findAndCountAll({
        where: { userId: user.id },
        order: [["createdAt", "DESC"]],
        limit,
        offset
    });
    return { total: count, page, limit, payments: rows };
};

export const getPayment = async (user, paymentId) => {
    if (!isUuid(paymentId)) throw BadRequestExeption("invalid payment id");
    const payment = await paymentmodel.findByPk(paymentId);
    if (!payment || (payment.userId !== user.id && user.role < RoleEnum.ADMIN)) {
        throw NotfoundExeption("Payment not found");
    }
    return payment;
};

export const paymentsSummary = async () => {
    const rows = await paymentmodel.findAll({
        attributes: ["status", [fn("COUNT", col("id")), "count"], [fn("COALESCE", fn("SUM", col("amount")), 0), "total"]],
        group: ["status"],
        raw: true
    });
    const byStatus = Object.fromEntries(
        rows.map((row) => [row.status, { count: Number(row.count), total: Number(row.total) }])
    );
    return { currency: CURRENCY, byStatus };
};
