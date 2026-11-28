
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

const UPDATABLE_FIELDS = ["firstName", "lastName", "username", "phone", "DOB", "image", "coverImage", "gender"]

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
   if (update.coverImage !== undefined && (!Array.isArray(update.coverImage) || update.coverImage.some((i) => typeof i !== "string"))) {
      throw BadRequestExeption("coverImage must be an array of strings")
   }

   const account = await findByIdAndUpdate({model:usermodel,id:user._id,update})
   return account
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
