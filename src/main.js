import express from 'express'
import cors from "cors"

import { globalerrorhandling, notFoundHandler } from './middleware/index.js'
import {
    admincontroller,
    authenticationcontroller,
    chatcontroller,
    scannercontroller,
    bookingcontroller,
    journeycontroller,
    messagecontroller,
    paymentcontroller,
    ticketcontroller,
    usercontroller
} from './modules/index.js'
import { bootstrapdb, sequelize } from './db/connection.db.js'
import { CORS_ORIGINS, NODE_ENV, port } from './modules/config.js'
import { startBookingExpiryJob } from './modules/booking/booking.service.js'
import { startFraudScanJob } from './modules/admin/fraud.service.js'

const app = express()

if (process.env.TRUST_PROXY) app.set("trust proxy", process.env.TRUST_PROXY)
app.disable("x-powered-by")

app.use(cors(CORS_ORIGINS.length ? { origin: CORS_ORIGINS } : {}))
app.use(express.json({ limit: "1mb" }))

app.get("/", (req, res) => res.status(200).send({ message: 'welcome to api' }))
app.get("/health", async (req, res) => {
    try {
        await sequelize.query("SELECT 1")
        return res.status(200).json({ status: "ok" })
    } catch {
        return res.status(503).json({ status: "db_unavailable" })
    }
})

app.use("/auth", authenticationcontroller)
app.use("/user", usercontroller)
app.use("/message", messagecontroller)
app.use("/booking", bookingcontroller)
app.use("/payment", paymentcontroller)
app.use("/journey", journeycontroller)
app.use("/ticket", ticketcontroller)
app.use("/chat", chatcontroller)
app.use("/admin", admincontroller)
app.use("/scanner", scannercontroller)

app.use(notFoundHandler)
app.use(globalerrorhandling)

const start = async () => {
    try {
        await bootstrapdb()
    } catch (error) {
        console.error("fail to connect DB:", error.message)
        process.exit(1)
    }

    const server = app.listen(port, () => console.log(`[${NODE_ENV}] app listening on port ${port}`))
    server.on("error", (error) => {
        console.error("server error:", error.message)
        process.exit(1)
    })

    const stopBookingJob = startBookingExpiryJob()
    const stopFraudJob = startFraudScanJob()
    const stopJobs = () => { stopBookingJob(); stopFraudJob() }

    const shutdown = (signal) => {
        console.log(`${signal} received, shutting down...`)
        stopJobs()
        server.close(async () => {
            await sequelize.close().catch(() => {})
            process.exit(0)
        })
        setTimeout(() => process.exit(1), 10_000).unref()
    }
    process.on("SIGINT", () => shutdown("SIGINT"))
    process.on("SIGTERM", () => shutdown("SIGTERM"))
}

process.on("unhandledRejection", (reason) => console.error("unhandledRejection:", reason))

start()
