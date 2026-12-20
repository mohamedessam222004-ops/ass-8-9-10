import { invoicemodel, paymentmodel } from "../../db/model/index.js";
import {
    InvoiceStatusEnum,
    PaymentStatusEnum,
    WalletTransactionReasonEnum,
    WalletTransactionTypeEnum
} from "../../common/enum/index.js";
import { toCents } from "./money.js";
import { applyWalletChange, getOrCreateWallet } from "./wallet.core.js";

export const refundApprovedPayment = async ({ bookingId, transaction }) => {
    const payment = await paymentmodel.findOne({
        where: { bookingId },
        transaction,
        lock: transaction.LOCK.UPDATE
    });
    if (!payment || payment.status !== PaymentStatusEnum.APPROVED) return null;

    const cents = toCents(payment.amount);
    let wallet = null;
    if (cents > 0) {
        wallet = await getOrCreateWallet(payment.userId, { transaction, lock: true });
        await applyWalletChange({
            wallet,
            type: WalletTransactionTypeEnum.CREDIT,
            cents,
            reason: WalletTransactionReasonEnum.REFUND,
            referenceType: "payment",
            referenceId: payment.id,
            transaction
        });
    }

    payment.status = PaymentStatusEnum.REFUNDED;
    payment.refundedAt = new Date();
    await payment.save({ transaction });

    await invoicemodel.update(
        { status: InvoiceStatusEnum.VOID },
        { where: { paymentId: payment.id }, transaction }
    );

    // الرصيد بعد الاسترداد (عشان الواجهة تعرضه على طول)
    payment.walletBalance = wallet ? Number(wallet.balance) : null;
    return payment;
};
