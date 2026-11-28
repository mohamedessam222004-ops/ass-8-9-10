import crypto from "node:crypto";
import { PaymentMethodTypeEnum, PaymentProviderEnum } from "../../../common/enum/payment.enum.js";

const { CARD, MOBILE_WALLET } = PaymentMethodTypeEnum;

const PROVIDER_TYPE = {
    [PaymentProviderEnum.VISA]: CARD,
    [PaymentProviderEnum.MASTERCARD]: CARD,
    [PaymentProviderEnum.MEEZA]: CARD,
    [PaymentProviderEnum.VODAFONE_CASH]: MOBILE_WALLET,
    [PaymentProviderEnum.ORANGE_CASH]: MOBILE_WALLET,
    [PaymentProviderEnum.ETISALAT_CASH]: MOBILE_WALLET,
    [PaymentProviderEnum.WE_PAY]: MOBILE_WALLET,
    [PaymentProviderEnum.INSTAPAY]: MOBILE_WALLET,
[PaymentProviderEnum.E_WALLET]: MOBILE_WALLET,
};

const SCENARIOS = {
    declined: { last4: "0002", chargeError: "card_declined" },
    insufficient: { last4: "9995", chargeError: "insufficient_funds" },
    expired: { last4: "0069", attachError: "expired_card" }
};

const log = (...args) => console.log("[mock-gateway]", ...args);

const parseToken = (token) => {
    if (typeof token !== "string") return null;

    for (const provider of Object.keys(PROVIDER_TYPE)) {
        if (token === `tok_${provider}`) return { provider, scenario: null };
        for (const scenario of Object.keys(SCENARIOS)) {
            if (token === `tok_${provider}_${scenario}`) return { provider, scenario };
        }
    }
    return null;
};

const newRef = (prefix) => `${prefix}_${crypto.randomBytes(8).toString("hex")}`;

export const mockGateway = {
    name: "mock",

    async attachToken(token) {
        const parsed = parseToken(token);
        if (!parsed) return { ok: false, reason: "invalid_token" };

        const scenario = parsed.scenario ? SCENARIOS[parsed.scenario] : null;
        if (scenario?.attachError) return { ok: false, reason: scenario.attachError };

        const type = PROVIDER_TYPE[parsed.provider];
        return {
            ok: true,
            gatewayToken: token,
            type,
            provider: parsed.provider,
            last4: scenario?.last4 ?? "4242",
            expMonth: type === CARD ? 12 : null,
            expYear: type === CARD ? new Date().getUTCFullYear() + 3 : null
        };
    },

    async charge({ amount, currency, gatewayToken, reference }) {
        const parsed = parseToken(gatewayToken);
        if (!parsed) return { approved: false, reason: "invalid_token" };

        const scenario = parsed.scenario ? SCENARIOS[parsed.scenario] : null;
        if (scenario?.chargeError) {
            log("charge DECLINED", { reference, amount, currency, reason: scenario.chargeError });
            return { approved: false, reason: scenario.chargeError };
        }

        const gatewayRef = newRef("mock_ch");
        log("charge approved", { gatewayRef, reference, amount, currency });
        return { approved: true, gatewayRef };
    },

    async refund({ gatewayRef, amount, reference, reason }) {
        const refundRef = newRef("mock_rf");
        log("refund approved", { refundRef, gatewayRef, reference, amount, reason });
        return { approved: true, refundRef };
    }
};
