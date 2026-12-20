export const PaymentStatusEnum = {
    PENDING: "pending",
    APPROVED: "approved",
    REJECTED: "rejected",
    REFUNDED: "refunded"
}

export const PaymentSourceEnum = {
    WALLET: "wallet",
    METHOD: "method"
}

export const PaymentMethodTypeEnum = {
    CARD: "card",
    MOBILE_WALLET: "mobile_wallet"
}

export const PaymentProviderEnum = {
    VISA: "visa",
    MASTERCARD: "mastercard",
    MEEZA: "meeza",
    VODAFONE_CASH: "vodafone_cash",
    ORANGE_CASH: "orange_cash",
    ETISALAT_CASH: "etisalat_cash",
    WE_PAY: "we_pay",
     INSTAPAY: "instapay",
    E_WALLET: "e_wallet"
}

export const WalletTransactionTypeEnum = {
    CREDIT: "credit",
    DEBIT: "debit"
}

export const WalletTransactionReasonEnum = {
    TOPUP: "topup",
    BOOKING_PAYMENT: "booking_payment",
    REFUND: "refund",
    LOYALTY_REWARD: "loyalty_reward"   // كل 100 نقطة = 10 جنيه في المحفظة
}

export const InvoiceStatusEnum = {
    ISSUED: "issued",
    VOID: "void"
}
