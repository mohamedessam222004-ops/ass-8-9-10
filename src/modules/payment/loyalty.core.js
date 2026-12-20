import { passengermodel, wallettransactionmodel } from "../../db/model/index.js";
import { WalletTransactionReasonEnum, WalletTransactionTypeEnum } from "../../common/enum/index.js";
import { LOYALTY_POINTS_PER_TICKET, LOYALTY_REDEEM_EGP, LOYALTY_REDEEM_POINTS } from "../config.js";
import { applyWalletChange, getOrCreateWallet } from "./wallet.core.js";
import { toCents } from "./money.js";

// =====================================================================
// نقاط المكافأة: كل تذكرة (مقطع في الحجز) = LOYALTY_POINTS_PER_TICKET نقطة.
// أول ما الرصيد يوصل LOYALTY_REDEEM_POINTS نقطة بيتحول أوتوماتيك لـ LOYALTY_REDEEM_EGP جنيه في محفظة التطبيق،
// والباقي بيفضل نقاط. كله جوه نفس الـ transaction بتاعة تأكيد الحجز.
// =====================================================================

export const pointsForTickets = (tickets) => Math.max(0, tickets) * LOYALTY_POINTS_PER_TICKET;

export const awardLoyaltyInTransaction = async ({ passengerId, tickets, bookingId, transaction }) => {
    const passenger = await passengermodel.findByPk(passengerId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!passenger) return null;
    const earned = pointsForTickets(tickets);
    let points = passenger.loyaltyPoints + earned;
    const rewards = LOYALTY_REDEEM_POINTS > 0 ? Math.floor(points / LOYALTY_REDEEM_POINTS) : 0;
    points -= rewards * LOYALTY_REDEEM_POINTS;
    passenger.loyaltyPoints = points;
    await passenger.save({ transaction });

    let rewardEgp = 0;
    if (rewards > 0) {
        rewardEgp = rewards * LOYALTY_REDEEM_EGP;
        const wallet = await getOrCreateWallet(passenger.userId, { transaction, lock: true });
        await applyWalletChange({
            wallet,
            type: WalletTransactionTypeEnum.CREDIT,
            cents: toCents(rewardEgp),
            reason: WalletTransactionReasonEnum.LOYALTY_REWARD,
            referenceType: "booking",
            referenceId: bookingId,
            note: `${rewards * LOYALTY_REDEEM_POINTS} points`,
            transaction
        });
    }
    return { earned, points, rewardEgp };
};

// إلغاء حجز مؤكد: النقاط اللي اتاخدت عليه بتتشال (من غير ما الرصيد ينزل تحت صفر)
export const revokeLoyaltyInTransaction = async ({ passengerId, tickets, transaction }) => {
    const passenger = await passengermodel.findByPk(passengerId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!passenger) return;
    passenger.loyaltyPoints = Math.max(passenger.loyaltyPoints - pointsForTickets(tickets), 0);
    await passenger.save({ transaction });
};

export const loyaltySummary = async (user) => {
    const passenger = await passengermodel.findOne({ where: { userId: user.id } });
    const points = passenger?.loyaltyPoints ?? 0;
    const wallet = await getOrCreateWallet(user.id);
    const rewards = await wallettransactionmodel.findAll({
        where: { walletId: wallet.id, reason: WalletTransactionReasonEnum.LOYALTY_REWARD },
        order: [["id", "DESC"]],
        limit: 20
    });
    return {
        points,
        pointsPerTicket: LOYALTY_POINTS_PER_TICKET,
        rewardEvery: LOYALTY_REDEEM_POINTS,
        rewardEgp: LOYALTY_REDEEM_EGP,
        pointsToNextReward: LOYALTY_REDEEM_POINTS - (points % LOYALTY_REDEEM_POINTS),
        totalRewardsEgp: rewards.reduce((s, r) => s + Number(r.amount), 0),
        rewards: rewards.map((r) => ({ amount: Number(r.amount), createdAt: r.createdAt, bookingId: r.referenceId }))
    };
};
