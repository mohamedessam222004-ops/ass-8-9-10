import crypto from "node:crypto";
import { sequelize } from "../../db/connection.db.js";
import { wallettransactionmodel } from "../../db/model/index.js";
import { WalletTransactionReasonEnum, WalletTransactionTypeEnum } from "../../common/enum/index.js";
import { BadRequestExeption, conflictExeption, paymentRequiredExeption } from "../../common/exceptions/error.exceptions.js";
import { isUuid, parsePagination } from "../../common/utils/validators.js";
import { TOPUP_MAX_AMOUNT, TOPUP_MIN_AMOUNT } from "../config.js";
import { chargeWithGateway, safeGatewayRefund } from "./gateway/index.js";
import { fromCents, parseAmountToCents, toCents } from "./money.js";
import { getUsableMethod, methodLabel } from "./paymentMethod.service.js";
import { applyWalletChange, getOrCreateWallet } from "./wallet.core.js";

const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9_\-:.]{8,100}$/;

export const getWallet = async (user) => await getOrCreateWallet(user.id);

export const listWalletTransactions = async (user, query = {}) => {
    const wallet = await getOrCreateWallet(user.id);
    const { page, limit, offset } = parsePagination(query, { defaultLimit: 20, maxLimit: 100 });

    const { rows, count } = await wallettransactionmodel.findAndCountAll({
        where: { walletId: wallet.id },
        order: [["id", "DESC"]],
        limit,
        offset
    });

    return { balance: wallet.balance, currency: wallet.currency, total: count, page, limit, transactions: rows };
};

export const topUpWallet = async (user, body = {}, idempotencyKey) => {
    const cents = parseAmountToCents(body?.amount, { min: TOPUP_MIN_AMOUNT, max: TOPUP_MAX_AMOUNT });
    if (!isUuid(body?.paymentMethodId)) throw BadRequestExeption("paymentMethodId is required");
    if (idempotencyKey !== undefined && !IDEMPOTENCY_KEY_REGEX.test(idempotencyKey)) {
        throw BadRequestExeption("Idempotency-Key must be 8-100 characters (letters, digits, - _ : .)");
    }

    const outcome = await sequelize.transaction(async (transaction) => {
        const wallet = await getOrCreateWallet(user.id, { transaction, lock: true });

        if (idempotencyKey) {
            const previous = await wallettransactionmodel.findOne({
                where: { walletId: wallet.id, idempotencyKey },
                transaction
            });
            if (previous) {
                if (previous.reason !== WalletTransactionReasonEnum.TOPUP || toCents(previous.amount) !== cents) {
                    throw conflictExeption("This Idempotency-Key was already used for a different request");
                }
                return { replayed: true, wallet, entry: previous };
            }
        }

        const method = await getUsableMethod(user.id, body.paymentMethodId, { transaction });

        const charge = await chargeWithGateway({
            amount: fromCents(cents),
            currency: wallet.currency,
            gatewayToken: method.gatewayToken,
            reference: `topup:${wallet.id}:${idempotencyKey ?? crypto.randomUUID()}`
        });
        if (!charge.approved) return { rejected: true, reason: charge.reason };

        try {
            const entry = await applyWalletChange({
                wallet,
                type: WalletTransactionTypeEnum.CREDIT,
                cents,
                reason: WalletTransactionReasonEnum.TOPUP,
                referenceType: "gateway",
                referenceId: charge.gatewayRef,
                idempotencyKey: idempotencyKey ?? null,
                note: `Top-up from ${methodLabel(method)}`,
                transaction
            });
            return { replayed: false, wallet, entry };
        } catch (error) {
            await safeGatewayRefund({
                gatewayRef: charge.gatewayRef,
                amount: fromCents(cents),
                reference: `topup-rollback:${wallet.id}`,
                reason: "topup_rollback"
            });
            throw error;
        }
    });

    if (outcome.rejected) {
        throw paymentRequiredExeption(`Top-up rejected: ${outcome.reason}`, {
            isses: { reason: outcome.reason, retryable: true }
        });
    }

    return {
        status: outcome.replayed ? 200 : 201,
        data: {
            replayed: outcome.replayed,
            wallet: { id: outcome.wallet.id, balance: outcome.wallet.balance, currency: outcome.wallet.currency },
            transaction: outcome.entry
        }
    };
};
