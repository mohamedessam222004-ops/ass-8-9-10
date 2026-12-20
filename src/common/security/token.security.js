import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import {
    ACCESS_ADMIN_TOKEN_SIGNATURE,
    ACCESS_TOKEN_EXPIRES_IN,
    ACCESS_USER_TOKEN_SIGNATURE,
    REFRESH_ADMIN_TOKEN_SIGNATURE,
    REFRESH_TOKEN_EXPIRES_IN,
    REFRESH_USER_TOKEN_SIGNATURE
} from '../../modules/config.js'
import { forbiddenExeption, unauthorizedExeption } from '../exceptions/error.exceptions.js'
import { usermodel } from '../../db/model/user.model.js'
import { usersessionmodel } from '../../db/model/userSession.model.js'
import { tokenTypeEnum } from '../enum/security.enum.js'
import { RoleEnum } from '../enum/user.gender.js'
import { isUuid } from '../utils/validators.js'

const SIGNATURES = {
    [RoleEnum.ADMIN]: { access: ACCESS_ADMIN_TOKEN_SIGNATURE, refresh: REFRESH_ADMIN_TOKEN_SIGNATURE },
    [RoleEnum.USER]: { access: ACCESS_USER_TOKEN_SIGNATURE, refresh: REFRESH_USER_TOKEN_SIGNATURE }
}

const getSignature = ({ tokenType = tokenTypeEnum.ACCESS, role = RoleEnum.USER } = {}) => {
    const signatures = SIGNATURES[role] ?? SIGNATURES[RoleEnum.USER]
    return tokenType === tokenTypeEnum.REFRESH ? signatures.refresh : signatures.access
}

export const newTokenId = () => crypto.randomUUID()

export const createtoken = async ({ payload = {}, options = {}, secret = ACCESS_USER_TOKEN_SIGNATURE } = {}) =>
    jwt.sign(payload, secret, { algorithm: 'HS256', ...options })

export const verifytoken = async ({ token = "", secret = ACCESS_USER_TOKEN_SIGNATURE } = {}) =>
    jwt.verify(token, secret, { algorithms: ['HS256'] })

const invalidToken = (code, message = "Invalid token") => unauthorizedExeption(message, { isses: { code } })

export const decodeToken = async ({ authorization = "", tokenType = tokenTypeEnum.ACCESS } = {}) => {
    const [scheme, token] = String(authorization).trim().split(/\s+/)
    if (scheme !== "Bearer" || !token) {
        throw invalidToken("missing_token", "Missing or invalid Authorization header")
    }

    const decoded = jwt.decode(token)
    const role = Array.isArray(decoded?.aud) ? Number(decoded.aud[0]) : NaN
    if (!Object.values(RoleEnum).includes(role)) throw invalidToken("invalid_token")

    let payload
    try {
        payload = await verifytoken({ token, secret: getSignature({ tokenType, role }) })
    } catch (error) {
        if (error?.name === "TokenExpiredError") throw invalidToken("token_expired", "Token expired")
        if (error?.name === "JsonWebTokenError" || error?.name === "NotBeforeError") throw invalidToken("invalid_token")
        throw error
    }

    if (!isUuid(payload?.sub) || !isUuid(payload?.sid)) {
        throw invalidToken("invalid_token", "Invalid token, please log in again")
    }
    if (tokenType === tokenTypeEnum.REFRESH && typeof payload.jti !== "string") {
        throw invalidToken("invalid_token", "Invalid token, please log in again")
    }

    const user = await usermodel.findByPk(payload.sub)
    if (!user) throw invalidToken("invalid_token", "Invalid user")
    if (user.isActive === false) throw forbiddenExeption("Account is deactivated")

    if (user.role !== role) throw invalidToken("role_changed", "Please log in again")

    const session = await usersessionmodel.findByPk(payload.sid)
    if (!session || session.userId !== user.id || session.revokedAt || session.expiresAt <= new Date()) {
        throw invalidToken("session_revoked", "Session expired or revoked")
    }
    // حساب الأدمن: الجلسة لازم تكون اتعملت بعد كود الموبايل (التحقق بخطوتين)
    if (user.role === RoleEnum.ADMIN && !session.mfa) {
        throw invalidToken("mfa_required", "Please sign in again with your verification code")
    }

    return { user, payload, session }
}

export const createLoginCredentials = async ({ user, issuer, sessionId, jti, sessionExpiresAt }) => {
    const accessSignature = getSignature({ tokenType: tokenTypeEnum.ACCESS, role: user.role })
    const refreshSignature = getSignature({ tokenType: tokenTypeEnum.REFRESH, role: user.role })

    const refreshExpiresIn = sessionExpiresAt
        ? Math.max(Math.floor((new Date(sessionExpiresAt).getTime() - Date.now()) / 1000), 1)
        : REFRESH_TOKEN_EXPIRES_IN

    const common = { issuer, audience: [String(user.role)] }

    const access_token = await createtoken({
        payload: { sub: user.id, sid: sessionId },
        secret: accessSignature,
        options: { ...common, expiresIn: ACCESS_TOKEN_EXPIRES_IN }
    })

    const refresh_token = await createtoken({
        payload: { sub: user.id, sid: sessionId },
        secret: refreshSignature,
        options: { ...common, expiresIn: refreshExpiresIn, jwtid: jti }
    })

    return {
        token_type: "Bearer",
        access_token,
        access_token_expires_in: ACCESS_TOKEN_EXPIRES_IN,
        refresh_token,
        refresh_token_expires_in: refreshExpiresIn
    }
}
