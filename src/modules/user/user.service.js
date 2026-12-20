
import { Op } from "sequelize";
import{ findByIdAndUpdate} from '../../common/reposatry/base.reposatry.js'
import { usermodel } from "../../db/model/user.model.js";
import { usersessionmodel } from "../../db/model/userSession.model.js";
import { sequelize } from "../../db/connection.db.js";
import { encryption } from "../../common/security/encryption.security.js";
import { BadRequestExeption, NotfoundExeption } from "../../common/exceptions/error.exceptions.js";
import { isPhone, isUuid, normalizePhone, parsePagination } from "../../common/utils/validators.js";
import { gender_enum } from "../../common/enum/user.gender.js";

export const profile=async(account)=>{

   return account
}

// the profile photo is changed only through PUT /user/avatar (type and size checked there)
const UPDATABLE_FIELDS = ["firstName", "lastName", "username", "phone", "DOB", "coverImage", "gender"]

export const updateProfile=async(user,data)=>{

   const update = {}
   for (const field of UPDATABLE_FIELDS) {
      if (data?.[field] !== undefined) update[field] = data[field]
   }

   if (!Object.keys(update).length) throw BadRequestExeption("Nothing to update")

   if (update.phone !== undefined && update.phone !== null) {
      if (!isPhone(update.phone)) throw BadRequestExeption("phone must be 8-15 digits")
      update.phone = await encryption(normalizePhone(update.phone))
   }
   if (update.gender !== undefined && !Object.values(gender_enum).includes(update.gender)) {
      throw BadRequestExeption("gender must be 0 (male) or 1 (female)")
   }
   if (update.DOB !== undefined && update.DOB !== null) {
      const dob = new Date(update.DOB)
      if (Number.isNaN(dob.getTime()) || dob > new Date()) throw BadRequestExeption("DOB must be a valid past date")
      update.DOB = dob
   }
   // صور الغلاف: لينكات https بس (مفيش javascript: ولا data: ضخمة)، 5 بالكتير
   if (update.coverImage !== undefined && (!Array.isArray(update.coverImage) || update.coverImage.length > 5 ||
      update.coverImage.some((i) => typeof i !== "string" || i.length > 2048 || !/^https:\/\/[^\s<>"']+$/i.test(i)))) {
      throw BadRequestExeption("coverImage must be up to 5 https image links")
   }

   const account = await findByIdAndUpdate({model:usermodel,id:user._id,update})
   return account
}



// Profile photo, stored in users.image (the same column that keeps the Google photo link of Google accounts).
// The website crops and shrinks the picture to 256x256 before sending it, so a valid one is a few dozen KB.
const AVATAR_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/
const AVATAR_MAX_LENGTH = 400 * 1024

// نوع الملف الحقيقي من أول بايتات الصورة (مش من الاسم اللي المستخدم كاتبه)
const SIGNATURES = {
   jpeg: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
   png: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
   webp: (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP"
}

export const setAvatar = async (user, image) => {
   if (image !== null) {
      if (typeof image !== "string") throw BadRequestExeption("image must be a JPEG, PNG or WebP picture (data URL)")
      // الحجم الأول (قبل الـ regex) عشان نص ضخم ميستهلكش السيرفر
      if (image.length > AVATAR_MAX_LENGTH) throw BadRequestExeption("image is too large (max 300 KB)")
      const match = AVATAR_RE.exec(image)
      if (!match) throw BadRequestExeption("image must be a JPEG, PNG or WebP picture (data URL)")
      const bytes = Buffer.from(image.slice(image.indexOf(",") + 1), "base64")
      if (bytes.length < 12 || !SIGNATURES[match[1]](bytes)) throw BadRequestExeption("The file is not a real JPEG, PNG or WebP picture")
   }
   await findByIdAndUpdate({ model: usermodel, id: user._id, update: { image } })
   return { image }
}

export const listUsers = async ({ page, limit, q } = {}) => {
   const pagination = parsePagination({ page, limit })

   const where = {}
   if (typeof q === "string" && q.trim()) {
      const like = `%${q.trim().replace(/[%_\\]/g, "\\$&")}%`
      where[Op.or] = [
         { email: { [Op.iLike]: like } },
         { firstName: { [Op.iLike]: like } },
         { lastName: { [Op.iLike]: like } }
      ]
   }

   const { rows, count } = await usermodel.findAndCountAll({
      where,
      order: [["createdAt", "DESC"]],
      limit: pagination.limit,
      offset: pagination.offset
   })

   return { total: count, page: pagination.page, limit: pagination.limit, users: rows }
}

export const setUserStatus = async (admin, userId, isActive) => {
   if (!isUuid(userId)) throw BadRequestExeption("invalid user id")
   if (typeof isActive !== "boolean") throw BadRequestExeption("isActive must be true or false")
   if (userId.toLowerCase() === admin.id && !isActive) {
      throw BadRequestExeption("You cannot deactivate your own account")
   }

   const account = await usermodel.findByPk(userId)
   if (!account) throw NotfoundExeption("user not found")

   await sequelize.transaction(async (transaction) => {
      account.isActive = isActive
      await account.save({ transaction })

      if (!isActive) {
         await usersessionmodel.update(
            { revokedAt: new Date() },
            { where: { userId: account.id, revokedAt: null }, transaction }
         )
      }
   })

   return account
}
