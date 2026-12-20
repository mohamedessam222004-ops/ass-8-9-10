
import { DataTypes } from "sequelize";
import { sequelize } from "../connection.db.js";
import {
    gender_enum,
    providerEnum,
    RoleEnum
} from "../../common/enum/index.js";
import { splitFullName } from "../../common/utils/validators.js";

export const usermodel = sequelize.define(
    "user",
    {
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true,
        },

        _id: {
            type: DataTypes.VIRTUAL,
            get() {
                return this.getDataValue("id");
            },
        },

        firstName: {
            type: DataTypes.STRING(25),
            allowNull: false,
            validate: {
                notEmpty: true,
                len: [2, 25],
            },
            set(value) {
                this.setDataValue(
                    "firstName",
                    typeof value === "string" ? value.trim() : value
                );
            },
        },

        lastName: {
            type: DataTypes.STRING(25),
            allowNull: false,
            validate: {
                notEmpty: true,
                len: [2, 25],
            },
            set(value) {
                this.setDataValue(
                    "lastName",
                    typeof value === "string" ? value.trim() : value
                );
            },
        },

        email: {
            type: DataTypes.STRING,
            unique: true,
            allowNull: false,
            validate: {
                notEmpty: true,
            },
            set(value) {
                this.setDataValue(
                    "email",
                    typeof value === "string"
                        ? value.trim().toLowerCase()
                        : value
                );
            },
        },

        password: {
            type: DataTypes.TEXT,
        },

        phone: {
            type: DataTypes.TEXT,
        },

        DOB: {
            type: DataTypes.DATE,
        },
        // الرقم القومي متشفر (AES) + hash عشان نمنع نفس الرقم على حسابين. عمره ما بيرجع في الـ API
        nationalId: {
            type: DataTypes.TEXT,
        },
        nationalIdHash: {
            type: DataTypes.STRING(64),
            unique: true,
        },
        nationalIdLast4: {
            type: DataTypes.STRING(4),
        },

        confirmEmail: {
            type: DataTypes.DATE,
        },

        image: {
            type: DataTypes.TEXT,
        },

        coverImage: {
            type: DataTypes.ARRAY(DataTypes.TEXT),
            defaultValue: [],
        },

        gender: {
            type: DataTypes.INTEGER,
            defaultValue: gender_enum.MALE,
            validate: {
                isIn: [Object.values(gender_enum)],
            },
        },

        role: {
            type: DataTypes.INTEGER,
            defaultValue: RoleEnum.USER,
            validate: {
                isIn: [Object.values(RoleEnum)],
            },
        },

        provider: {
            type: DataTypes.INTEGER,
            defaultValue: providerEnum.SYSTEM,
            validate: {
                isIn: [Object.values(providerEnum)],
            },
        },

        isActive: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: true,
        },

        // قفل الحساب بعد المحاولات الغلط (الباسورد أو كود التحقق بخطوتين)
        failedLoginAttempts: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0,
        },
        lockedUntil: {
            type: DataTypes.DATE,
        },

        // التحقق بخطوتين (TOTP) للأدمن: السر متشفر (AES-GCM) وعمره ما بيرجع في الـ API
        mfaSecret: {
            type: DataTypes.TEXT,
        },
        mfaEnabledAt: {
            type: DataTypes.DATE,
        },
        // آخر خطوة وقت (30 ثانية) اتقبلت: نفس الكود ميتقبلش مرتين
        mfaLastStep: {
            type: DataTypes.BIGINT,
        },

        username: {
            type: DataTypes.VIRTUAL,

            set(value) {
                const name = splitFullName(value);
                if (!name) return;
                this.setDataValue("firstName", name.firstName);
                this.setDataValue("lastName", name.lastName);
            },

            get() {
                return `${this.firstName} ${this.lastName}`;
            },
        },
    },

    {
        tableName: "users",
        timestamps: true,

        hooks: {
            beforeFind(options) {
                if (
                    options?.where &&
                    typeof options.where.email === "string"
                ) {
                    options.where.email = options.where.email
                        .trim()
                        .toLowerCase();
                }
            },
        },

        validate: {
            passwordRequiredForSystem() {
                if (
                    this.provider == providerEnum.SYSTEM &&
                    !this.password
                ) {
                    throw new Error("password is required");
                }
            },
        },
    }
);

usermodel.prototype.toJSON = function () {
    const values = { ...this.get({ plain: true }) };
    delete values.password;
    delete values.nationalId;
    delete values.nationalIdHash;
    delete values.mfaSecret;
    delete values.mfaLastStep;
    delete values.failedLoginAttempts;
    delete values.lockedUntil;
    return values;
};
