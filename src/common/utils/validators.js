const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const isUuid = (value) => typeof value === "string" && UUID_REGEX.test(value)

export const parsePagination = ({ page, limit } = {}, { defaultLimit = 10, maxLimit = 50 } = {}) => {
    const safePage = Math.max(parseInt(page) || 1, 1)
    const safeLimit = Math.min(Math.max(parseInt(limit) || defaultLimit, 1), maxLimit)
    return { page: safePage, limit: safeLimit, offset: (safePage - 1) * safeLimit }
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const PHONE_REGEX = /^\+?\d{8,15}$/

export const isEmail = (value) => typeof value === "string" && value.length <= 254 && EMAIL_REGEX.test(value.trim())
export const isPhone = (value) => typeof value === "string" && PHONE_REGEX.test(value.replace(/[\s-]/g, ""))
export const normalizePhone = (value) => value.replace(/[\s-]/g, "")

export const isStrongPassword = (value) =>
    typeof value === "string" && value.length >= 8 && value.length <= 128 && /[A-Za-z]/.test(value) && /\d/.test(value)

export const splitFullName = (value) => {
    const parts = String(value ?? "").trim().split(/\s+/).filter(Boolean)
    if (!parts.length) return null
    const firstName = parts[0]
    const lastName = parts.length > 1 ? parts.slice(1).join(" ") : parts[0]
    return { firstName: firstName.slice(0, 25), lastName: lastName.slice(0, 25) }
}
