import crypto from "node:crypto";
import { paymentmethodmodel, usermodel } from "../../db/model/index.js";
import { BadRequestExeption, conflictExeption, forbiddenExeption } from "../../common/exceptions/error.exceptions.js";
import { encryption } from "../../common/security/encryption.security.js";
import { splitFullName } from "../../common/utils/validators.js";
import { gender_enum, RoleEnum } from "../../common/enum/user.gender.js";
import { ENC_KEY, MIN_PASSENGER_AGE, REQUIRE_COMPLETE_PROFILE } from "../config.js";

// =====================================================================
// البروفايل الإجباري: بعد أول تسجيل دخول الراكب لازم يدخل اسمه وتاريخ ميلاده (السن) ورقمه القومي
// ووسيلة دفع واحدة على الأقل، وإلا الحجز والدفع بيترفضوا (403 profile_incomplete).
// الرقم القومي بيتخزن متشفر + hash (عشان مايتكررش على حسابين) + آخر 4 أرقام للعرض بس.
// =====================================================================

// أكواد المحافظات في الرقم القومي المصري (الخانة 8 و 9)
const GOVERNORATES = new Set(["01", "02", "03", "04", "11", "12", "13", "14", "15", "16", "17", "18", "19", "21", "22", "23", "24", "25", "26", "27", "28", "29", "31", "32", "33", "34", "35", "88"]);

const nidHash = (nid) => crypto.createHmac("sha256", `${ENC_KEY}:national-id`).update(nid).digest("hex");

// الرقم القومي: 14 رقم. [قرن 2=1900 / 3=2000][YYMMDD][محافظة 2][تسلسل 4، الخانة 13 فردي = ذكر][رقم تحقق]
export const parseNationalId = (value) => {
    const nid = String(value ?? "").replace(/[\s-]/g, "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
    if (!/^[23]\d{13}$/.test(nid)) return { error: "National ID must be 14 digits and start with 2 or 3" };
    const year = (nid[0] === "2" ? 1900 : 2000) + Number(nid.slice(1, 3));
    const month = Number(nid.slice(3, 5));
    const day = Number(nid.slice(5, 7));
    const birth = new Date(Date.UTC(year, month - 1, day));
    if (birth.getUTCMonth() !== month - 1 || birth.getUTCDate() !== day || birth > new Date()) {
        return { error: "The birth date inside the national ID is not valid" };
    }
    if (!GOVERNORATES.has(nid.slice(7, 9))) return { error: "The governorate code inside the national ID is not valid" };
    return { nid, birth, gender: Number(nid[12]) % 2 === 1 ? gender_enum.MALE : gender_enum.FEMALE };
};

const ageOf = (dob) => {
    if (!dob) return null;
    const d = new Date(dob), now = new Date();
    let age = now.getUTCFullYear() - d.getUTCFullYear();
    if (now.getUTCMonth() < d.getUTCMonth() || (now.getUTCMonth() === d.getUTCMonth() && now.getUTCDate() < d.getUTCDate())) age -= 1;
    return age;
};

const placeholderName = (n) => !n || /^_+$/.test(n) || n.endsWith("_");

export const profileStatus = async (user) => {
    const account = user.nationalIdHash === undefined ? await usermodel.findByPk(user.id) : user;
    const methods = await paymentmethodmodel.count({ where: { userId: account.id } });
    const missing = [];
    if (placeholderName(account.firstName) || placeholderName(account.lastName)) missing.push("name");
    if (!account.DOB) missing.push("dateOfBirth");
    if (!account.nationalIdHash) missing.push("nationalId");
    if (!methods) missing.push("paymentMethod");
    return {
        // الأدمن مش محتاج يكمّل بروفايل راكب
        complete: account.role === RoleEnum.ADMIN || !missing.length,
        missing: account.role === RoleEnum.ADMIN ? [] : missing,
        profile: {
            firstName: account.firstName,
            lastName: account.lastName,
            dateOfBirth: account.DOB ? new Date(account.DOB).toISOString().slice(0, 10) : null,
            age: ageOf(account.DOB),
            nationalId: account.nationalIdLast4 ? `**********${account.nationalIdLast4}` : null,
            gender: account.gender,
            paymentMethods: methods
        }
    };
};

// PUT /user/onboarding { fullName | firstName+lastName, dateOfBirth (YYYY-MM-DD), nationalId }
export const saveOnboarding = async (user, body = {}) => {
    const account = await usermodel.findByPk(user.id);
    const update = {};

    const name = body.fullName !== undefined ? splitFullName(body.fullName)
        : body.firstName !== undefined || body.lastName !== undefined ? { firstName: String(body.firstName ?? "").trim(), lastName: String(body.lastName ?? "").trim() } : null;
    if (name) {
        if (!name.firstName || name.firstName.length < 2 || !name.lastName || name.lastName.length < 2 || name.firstName.length > 25 || name.lastName.length > 25) {
            throw BadRequestExeption("Enter your first and last name (2-25 letters each)");
        }
        if (![name.firstName, name.lastName].every((n) => /^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u.test(n))) throw BadRequestExeption("The name can only contain letters");
        update.firstName = name.firstName;
        update.lastName = name.lastName;
    }

    let dob = null;
    if (body.dateOfBirth !== undefined) {
        dob = new Date(`${String(body.dateOfBirth).slice(0, 10)}T00:00:00Z`);
        if (Number.isNaN(dob.getTime()) || dob > new Date()) throw BadRequestExeption("dateOfBirth must be a valid past date (YYYY-MM-DD)");
        const age = ageOf(dob);
        if (age < MIN_PASSENGER_AGE || age > 110) throw BadRequestExeption(`Passengers must be at least ${MIN_PASSENGER_AGE} years old`);
        update.DOB = dob;
    }

    if (body.nationalId !== undefined) {
        const parsed = parseNationalId(body.nationalId);
        if (parsed.error) throw BadRequestExeption(parsed.error, { field: "nationalId" });
        const birth = dob ?? (account.DOB ? new Date(account.DOB) : null);
        if (birth && parsed.birth.toISOString().slice(0, 10) !== new Date(birth).toISOString().slice(0, 10)) {
            throw BadRequestExeption("The national ID does not match your date of birth", { field: "nationalId" });
        }
        const hash = nidHash(parsed.nid);
        const other = await usermodel.findOne({ where: { nationalIdHash: hash } });
        if (other && other.id !== account.id) throw conflictExeption("This national ID is already registered on another account", { field: "nationalId" });
        update.nationalId = await encryption(parsed.nid);
        update.nationalIdHash = hash;
        update.nationalIdLast4 = parsed.nid.slice(-4);
        update.gender = parsed.gender;
        if (!update.DOB && !account.DOB) update.DOB = parsed.birth;
    }

    if (!Object.keys(update).length) throw BadRequestExeption("Nothing to save");
    await account.update(update);
    return await profileStatus(account);
};

// middleware: الحجز والدفع للراكب اللي كمّل بياناته بس
export const requireCompleteProfile = () => async (req, res, next) => {
    if (!REQUIRE_COMPLETE_PROFILE || req.user?.role === RoleEnum.ADMIN) return next();
    const status = await profileStatus(req.user);
    if (!status.complete) {
        forbiddenExeption("Complete your profile first (name, age, national ID and a payment method)", { code: "profile_incomplete", missing: status.missing });
    }
    next();
};

export const assertProfileComplete = async (user) => {
    if (!REQUIRE_COMPLETE_PROFILE || user.role === RoleEnum.ADMIN) return;
    const status = await profileStatus(user);
    if (!status.complete) {
        forbiddenExeption("Complete your profile first (name, age, national ID and a payment method)", { code: "profile_incomplete", missing: status.missing });
    }
};
