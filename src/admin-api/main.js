// =====================================================================
// ARRIVE Admin API – باك اند منفصل للوحة الأدمن (port لوحده، CORS لوحده، routes الأدمن بس).
// بيستخدم نفس الداتابيز ونفس نظام الحسابات والتوكنز بتاع الباك اند الأساسي.
// التشغيل:  npm run admin:start   (الافتراضي http://localhost:4000)
// =====================================================================
import express from "express";
import { bootstrapdb, sequelize } from "../db/connection.db.js";
import { usermodel } from "../db/model/index.js";
import { ADMIN_CORS_ORIGINS, ADMIN_PORT, AUTH_RATE_LIMIT_PER_MINUTE, NODE_ENV } from "../modules/config.js";
import {
    authentication, authorization, corsPolicy, globalerrorhandling, notFoundHandler, originGuard, rateLimit, requireHttps, securityHeaders
} from "../middleware/index.js";
import { sucsessresponse } from "../common/utils/index.js";
import { RoleEnum } from "../common/enum/user.gender.js";
import { tokenTypeEnum } from "../common/enum/security.enum.js";
import { forbiddenExeption, unauthorizedExeption } from "../common/exceptions/error.exceptions.js";
import { requestContextMiddleware, securityEvent } from "../common/security/audit.security.js";
import { adminLogin, loginUser, logout, refreshTokens } from "../modules/authentication/authentication.service.js";
import { listSecurityEvents, SECURITY_RULES } from "../modules/security/security.service.js";
import { redeemHandoffCode } from "../modules/admin/handoff.js";
import { admincontroller } from "../modules/admin/index.js";
import { getCustomer, listCustomers, listPayments, listTrips, overview, setBlocked } from "./admin.service.js";

const app = express();
if (process.env.TRUST_PROXY) app.set("trust proxy", process.env.TRUST_PROXY);
app.disable("x-powered-by");
const cors = corsPolicy(ADMIN_CORS_ORIGINS, { allowMobileApp: false });
app.use(requestContextMiddleware);
app.use(securityHeaders);
app.use(requireHttps);
app.use(cors.middleware);
app.use(originGuard(cors));
app.use(rateLimit({ windowMs: 60_000, max: 600, name: "admin-api", skip: (req) => req.path === "/health" }));
app.use(express.json({ limit: "200kb", strict: true }));

const issuerOf = (req) => `${req.protocol}://${req.host}`;
const limiter = rateLimit({ windowMs: 60_000, max: AUTH_RATE_LIMIT_PER_MINUTE, name: "admin-auth" });
const adminView = (u) => ({ id: u.id, email: u.email, firstName: u.firstName, lastName: u.lastName, role: u.role });

app.get("/health", async (req, res) => {
    try { await sequelize.query("SELECT 1"); return res.json({ status: "ok", service: "admin-api" }); }
    catch { return res.status(503).json({ status: "db_unavailable" }); }
});

// ---------------------------------------------------------------- دخول الأدمن: الإيميل والباسورد -> التوكنز
// (من غير كود تحقق، قرار صاحب المشروع 2026-12-03). 5 باسوردات غلط = الحساب يتقفل 15 دقيقة
app.post("/auth/login", limiter, async (req, res) => {
    const data = await adminLogin(req.body, issuerOf(req), req.headers["user-agent"]);
    return sucsessresponse({ res, data: { ...data, user: adminView(data.user) } });
});

// من الموقع العادي: كود لمرة واحدة (60 ثانية) بيتبدّل بتوكنز أدمن.
// الكود بيطلع بس من جلسة أدمن اتعملت من لوحة الأدمن (decodeToken بيرفض أي جلسة أدمن من غيرها)
app.post("/auth/handoff", limiter, async (req, res) => {
    const userId = redeemHandoffCode(req.body?.code);
    if (!userId) unauthorizedExeption("This sign-in link has expired, please sign in again");
    const user = await usermodel.findByPk(userId);
    if (!user || user.role !== RoleEnum.ADMIN || user.isActive === false) forbiddenExeption("This account does not have admin access");
    securityEvent("admin_login", { userId: user.id, email: user.email, details: { via: "handoff" } });
    const data = await loginUser({ user, issuer: issuerOf(req), deviceInfo: `admin-panel ${req.headers["user-agent"] ?? ""}`.slice(0, 500), mfa: true });
    return sucsessresponse({ res, data: { ...data, user: adminView(user) } });
});

app.post("/auth/refresh-token", limiter, authentication(tokenTypeEnum.REFRESH), authorization(RoleEnum.ADMIN), async (req, res) =>
    sucsessresponse({ res, data: await refreshTokens(req.user, req.payload, req.authSession, issuerOf(req)) }));
app.post("/auth/logout", authentication(), async (req, res) => sucsessresponse({ res, data: await logout(req.payload) }));

// ---------------------------------------------------------------- كل اللي تحت للأدمن بس
const admin = express.Router();
admin.use(authentication(), authorization(RoleEnum.ADMIN));
admin.get("/me", (req, res) => sucsessresponse({ res, data: adminView(req.user) }));
admin.get("/overview", async (req, res) => sucsessresponse({ res, data: await overview(req.query) }));
admin.get("/customers", async (req, res) => sucsessresponse({ res, data: await listCustomers(req.query) }));
admin.get("/customers/:id", async (req, res) => sucsessresponse({ res, data: await getCustomer(req.params.id) }));
admin.patch("/customers/:id/block", async (req, res) => sucsessresponse({ res, data: await setBlocked(req.user, req.params.id, req.body) }));
admin.get("/trips", async (req, res) => sucsessresponse({ res, data: await listTrips(req.query) }));
admin.get("/payments", async (req, res) => sucsessresponse({ res, data: await listPayments(req.query) }));
app.use("/api", admin);
// التقارير التفصيلية، كشف التلاعب، التقييمات، أجهزة المسح (نفس routes الباك اند الأساسي)
app.use("/admin", admincontroller);

app.use(notFoundHandler);
app.use(globalerrorhandling);

const start = async () => {
    try { await bootstrapdb(); } catch (error) { console.error("fail to connect DB:", error.message); process.exit(1); }
    const server = app.listen(ADMIN_PORT, () => console.log(`[${NODE_ENV}] admin-api listening on port ${ADMIN_PORT}`));
    server.on("error", (error) => { console.error("server error:", error.message); process.exit(1); });
    const shutdown = () => server.close(async () => { await sequelize.close().catch(() => {}); process.exit(0); });
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
};
process.on("unhandledRejection", (reason) => console.error("unhandledRejection:", reason));
start();
