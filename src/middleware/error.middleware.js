import { NODE_ENV } from "../modules/config.js"

const classify = (error) => {
    if (error.cause?.status) {
        const { status, isses, ...rest } = error.cause
        return { status, message: error.message, isses: isses ?? (Object.keys(rest).length ? rest : undefined) }
    }

    switch (error.name) {
        case "SequelizeValidationError":
            return {
                status: 400,
                message: "Validation error",
                isses: { fields: (error.errors ?? []).map((e) => ({ field: e.path, message: e.message })) }
            }
        case "SequelizeUniqueConstraintError":
            return {
                status: 409,
                message: "Duplicate value",
                isses: { fields: (error.errors ?? []).map((e) => e.path) }
            }
        case "SequelizeForeignKeyConstraintError":
            return { status: 409, message: "Related record is missing or still in use" }
        case "SequelizeDatabaseError":
            if (["22P02", "22003", "22001", "22007", "22008"].includes(error.original?.code)) {
                return { status: 400, message: "Invalid input value" }
            }
            break
    }

    if (error.type === "entity.parse.failed") return { status: 400, message: "Invalid JSON body" }
    if (error.type === "entity.too.large") return { status: 413, message: "Request body is too large" }
    if (Number.isInteger(error.status) && error.status >= 400 && error.status < 600) {
        return { status: error.status, message: error.message }
    }

    return { status: 500, message: error.message || "server error" }
}

export const globalerrorhandling = (error, req, res, next) => {
    const { status, message, isses } = classify(error)

    if (status >= 500) console.error(`[error] ${req.method} ${req.originalUrl}:`, error)

    const isProduction = NODE_ENV === "production"
    return res.status(status).json({
        error_message: status >= 500 && isProduction ? "server error" : message,
        isses,
        ...(!isProduction && status >= 500 && { stack: error.stack })
    })
}

export const notFoundHandler = (req, res) =>
    res.status(404).json({ error_message: "invalid application routing" })
