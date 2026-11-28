import { ALLOW_MOCK_GATEWAY_IN_PRODUCTION, NODE_ENV, PAYMENT_GATEWAY } from "../../config.js";
import { mockGateway } from "./mock.gateway.js";

const gateways = { mock: mockGateway };

if (!gateways[PAYMENT_GATEWAY]) {
    throw new Error(`Unsupported PAYMENT_GATEWAY "${PAYMENT_GATEWAY}". Available: ${Object.keys(gateways).join(", ")}`);
}

if (PAYMENT_GATEWAY === "mock" && NODE_ENV === "production" && !ALLOW_MOCK_GATEWAY_IN_PRODUCTION) {
    throw new Error(
        "The mock payment gateway cannot run with NODE_ENV=production. " +
        "Configure a real gateway, or set ALLOW_MOCK_GATEWAY_IN_PRODUCTION=true for a demo."
    );
}

export const gateway = gateways[PAYMENT_GATEWAY];

const safely = (label, fallback, fn) => async (args) => {
    try {
        return await fn(args);
    } catch (error) {
        console.error(`[payment] gateway ${label} failed:`, error.message);
        return fallback;
    }
};

export const attachTokenWithGateway = safely("attachToken", { ok: false, reason: "gateway_unavailable" }, (token) => gateway.attachToken(token));
export const chargeWithGateway = safely("charge", { approved: false, reason: "gateway_unavailable" }, (args) => gateway.charge(args));
export const refundWithGateway = safely("refund", { approved: false, reason: "gateway_unavailable" }, (args) => gateway.refund(args));

export const safeGatewayRefund = async (args) => {
    const result = await refundWithGateway(args);
    if (!result.approved) {
        console.error("[payment] MANUAL ACTION NEEDED: could not refund gateway charge", args.gatewayRef, result.reason);
    }
    return result;
};
