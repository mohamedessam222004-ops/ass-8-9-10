// "My Profile": read the account, change the name / phone, delete the account.
//   GET    /user/me   -> the profile (phone decrypted, national ID masked, hasPassword)
//   PATCH  /user/me   { fullName?, phone? }   phone "" or null removes it
//   DELETE /user/me   { confirm: "DELETE", password? }   password required when the account has one
//
// Deleting an account: payments, invoices, wallets and bookings must stay for the accounts/audit (the database
// refuses to delete them), so the account is anonymised instead: every personal detail is erased for good
// (name, email, phone, national ID, birth date, photo, password), every session is signed out, and the data that
// belongs only to the person is deleted (saved places, cards, devices, chats, notifications, reviews, reset codes).
// The email and national ID are free again, so the person can sign up again later as a new account.
import { sequelize } from "../../db/connection.db.js";
import {
    bookingmodel,
    bookingsegmentmodel,
    bookingstatushistorymodel,
    favoritelocationmodel,
    notificationmodel,
    passengermodel,
    passwordresetmodel,
    paymentmethodmodel,
    tripreviewmodel,
    userdevicemodel,
    usermodel,
    usersessionmodel,
    chatconversationmodel,
} from "../../db/model/index.js";
import { BookingStatusEnum, SegmentStatusEnum } from "../../common/enum/booking.enum.js";
import { BadRequestExeption, conflictExeption, unauthorizedExeption } from "../../common/exceptions/error.exceptions.js";
import { compare } from "../../common/security/hash.security.js";
import { decryption, encryption } from "../../common/security/encryption.security.js";
import { isPhone, normalizePhone } from "../../common/utils/validators.js";
import { providerEnum } from "../../common/enum/user.gender.js";

const NAME_PART = /^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u;

const readPhone = async (phone) => {
    if (!phone) return null;
    try { return await decryption(phone); } catch { return null; }
};

export const myProfile = async (user) => {
    const u = await usermodel.findByPk(user.id);
    return {
        id: u.id,
        email: u.email,
        firstName: u.firstName,
        lastName: u.lastName,
        fullName: `${u.firstName} ${u.lastName}`.replace(/_+/g, "").trim(),
        phone: await readPhone(u.phone),
        image: u.image ?? null,
        provider: u.provider,
        hasPassword: !!u.password,
        dateOfBirth: u.DOB ? new Date(u.DOB).toISOString().slice(0, 10) : null,
        nationalId: u.nationalIdLast4 ? `**********${u.nationalIdLast4}` : null,
        gender: u.gender,
        role: u.role,
        memberSince: u.createdAt,
    };
};

export const updateMyProfile = async (user, body = {}) => {
    const update = {};
    if (body.fullName !== undefined) {
        const parts = typeof body.fullName === "string" ? body.fullName.trim().split(/\s+/).filter(Boolean) : [];
        if (parts.length < 2) throw BadRequestExeption("Enter your first and last name");
        if (parts.join(" ").length > 51) throw BadRequestExeption("Each name must be 2-25 letters");
        const name = { firstName: parts[0], lastName: parts.slice(1).join(" ") };
        if ([name.firstName, name.lastName].some((n) => n.length < 2 || n.length > 25)) throw BadRequestExeption("Each name must be 2-25 letters");
        if (![name.firstName, name.lastName].every((n) => NAME_PART.test(n))) throw BadRequestExeption("The name can only contain letters");
        update.firstName = name.firstName;
        update.lastName = name.lastName;
    }
    if (body.phone !== undefined) {
        if (body.phone === null || (typeof body.phone === "string" && !body.phone.trim())) update.phone = null;
        else if (typeof body.phone === "string" && isPhone(body.phone.trim())) update.phone = await encryption(normalizePhone(body.phone.trim()));
        else throw BadRequestExeption("phone must be 8-15 digits");
    }
    if (!Object.keys(update).length) throw BadRequestExeption("Nothing to update");
    const account = await usermodel.findByPk(user.id);
    await account.update(update);
    return myProfile(user);
};

export const deleteMyAccount = async (user, body = {}) => {
    if (body?.confirm !== "DELETE") throw BadRequestExeption('Type DELETE to confirm');
    const account = await usermodel.findByPk(user.id);
    if (account.password) {
        if (typeof body.password !== "string" || !body.password) throw BadRequestExeption("Enter your password to delete the account");
        if (!(await compare(body.password, account.password).catch(() => false))) throw unauthorizedExeption("Wrong password");
    }
    const passenger = await passengermodel.findOne({ where: { userId: account.id } });

    // a paid trip that has not happened yet: the person cancels it first (the refund goes to the wallet)
    if (passenger) {
        const upcoming = await sequelize.query(
            `SELECT 1 FROM bookings b JOIN booking_segments s ON s."bookingId" = b.id JOIN trips t ON t.id = s."tripId"
             WHERE b."passengerId" = :pid AND b.status = :confirmed AND t.start_time > now() LIMIT 1`,
            { replacements: { pid: passenger.id, confirmed: BookingStatusEnum.CONFIRMED }, type: sequelize.QueryTypes.SELECT }
        ).catch(() => []);
        if (upcoming.length) throw conflictExeption("You have an upcoming paid trip. Cancel it from My Tickets first, then delete the account.", { reason: "upcoming_trip" });
    }

    await sequelize.transaction(async (transaction) => {
        const uid = account.id;
        // unpaid bookings are released
        if (passenger) {
            const pending = await bookingmodel.findAll({ where: { passengerId: passenger.id, status: BookingStatusEnum.PENDING }, attributes: ["id"], transaction });
            if (pending.length) {
                const ids = pending.map((b) => b.id);
                await bookingmodel.update({ status: BookingStatusEnum.CANCELLED }, { where: { id: ids }, transaction });
                await bookingsegmentmodel.update({ status: SegmentStatusEnum.CANCELLED }, { where: { bookingId: ids }, transaction });
                await bookingstatushistorymodel.bulkCreate(ids.map((bookingId) => ({ bookingId, fromStatus: BookingStatusEnum.PENDING, toStatus: BookingStatusEnum.CANCELLED, note: "Account deleted" })), { transaction, hooks: false });
            }
        }
        // what belongs only to the person
        for (const model of [usersessionmodel, userdevicemodel, passwordresetmodel, paymentmethodmodel, favoritelocationmodel, tripreviewmodel, chatconversationmodel, notificationmodel]) {
            await model.destroy({ where: { userId: uid }, transaction });
        }
        // the account row stays (payments / invoices point to it) with nothing personal left
        await usermodel.update({
            firstName: "Deleted",
            lastName: "User",
            email: `deleted-${uid}@deleted.arrive`,
            password: null,
            phone: null,
            DOB: null,
            nationalId: null,
            nationalIdHash: null,
            nationalIdLast4: null,
            image: null,
            coverImage: null,
            confirmEmail: null,
            provider: providerEnum.GOOGLE, // no password any more; nobody can sign in to it
            isActive: false,
        }, { where: { id: uid }, transaction, validate: false });
    });
    return { deleted: true };
};

