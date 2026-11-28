import { walletmodel, wallettransactionmodel } from "../../db/model/index.js";
import { WalletTransactionTypeEnum } from "../../common/enum/index.js";
import { CURRENCY } from "../config.js";
import { fromCents, toCents } from "./money.js";

export class InsufficientFundsError extends Error {}

export const getOrCreateWallet = async (userId, { transaction, lock = false, currency = CURRENCY } = {}) => {
    const find = () =>
        walletmodel.findOne({
            where: { userId, currency },
            transaction,
            ...(lock && transaction && { lock: transaction.LOCK.UPDATE })
        });

    let wallet = await find();
    if (!wallet) {
        await walletmodel.bulkCreate([{ userId, currency }], { ignoreDuplicates: true, transaction });
        wallet = await find();
    }
    return wallet;
};

export const applyWalletChange = async ({
    wallet,
    type,
    cents,
    reason,
    referenceType = null,
    referenceId = null,
    idempotencyKey = null,
    note = null,
    transaction
}) => {
    const current = toCents(wallet.balance);
    const next = type === WalletTransactionTypeEnum.CREDIT ? current + cents : current - cents;
    if (next < 0) throw new InsufficientFundsError("Insufficient wallet balance");

    wallet.balance = fromCents(next);
    await wallet.save({ transaction });

    return await wallettransactionmodel.create(
        {
            walletId: wallet.id,
            type,
            reason,
            amount: fromCents(cents),
            balanceAfter: fromCents(next),
            referenceType,
            referenceId,
            idempotencyKey,
            note
        },
        { transaction }
    );
};
