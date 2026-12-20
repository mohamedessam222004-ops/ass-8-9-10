import { Router } from "express";
import { authentication, authorization } from "../../middleware/Authentication.Middleware.js";
import { sucsessresponse } from "../../common/utils/index.js";
import { RoleEnum } from "../../common/enum/user.gender.js";
import { dailyReport, overviewReport, routesReport, scansReport, stationsReport } from "./reports.service.js";
import { listFraudFlags, listFraudRules, reviewFraudFlag, runFraudScan, userRiskSummary } from "./fraud.service.js";
import { listReviews } from "../booking/review.service.js";
import { chatbotStats } from "../chat/chat.service.js";
import { listScanners, registerScanner, rotateScannerKey, updateScanner } from "../scanner/scanner.service.js";
import { listSecurityEvents, SECURITY_RULES } from "../security/security.service.js";

// كل مسارات /admin للأدمن بس
const router = Router();
router.use(authentication(), authorization(RoleEnum.ADMIN));

// ---- التقارير (FR-13)
router.get("/reports/overview", async (req, res) => sucsessresponse({ res, data: await overviewReport(req.query) }));
router.get("/reports/daily", async (req, res) => sucsessresponse({ res, data: await dailyReport(req.query) }));
router.get("/reports/routes", async (req, res) => sucsessresponse({ res, data: await routesReport(req.query) }));
router.get("/reports/stations", async (req, res) => sucsessresponse({ res, data: await stationsReport(req.query) }));
router.get("/reports/scans", async (req, res) => sucsessresponse({ res, data: await scansReport(req.query) }));
router.get("/reports/chatbot", async (req, res) => sucsessresponse({ res, data: await chatbotStats() }));

// ---- كشف التلاعب (FR-15)
router.get("/fraud/rules", async (req, res) => sucsessresponse({ res, data: { rules: [...listFraudRules(), ...SECURITY_RULES] } }));
// ---- السجل الأمني (محاولات دخول، قفل حسابات، تحقق بخطوتين، تجاوز حد الطلبات...)
router.get("/security/events", async (req, res) => sucsessresponse({ res, data: await listSecurityEvents(req.query) }));
router.get("/fraud/flags", async (req, res) => sucsessresponse({ res, data: await listFraudFlags(req.query) }));
router.post("/fraud/scan", async (req, res) => sucsessresponse({ res, data: await runFraudScan() }));
router.patch("/fraud/flags/:id", async (req, res) => sucsessresponse({ res, data: await reviewFraudFlag(req.user, req.params.id, req.body) }));
router.get("/fraud/users/:id", async (req, res) => sucsessresponse({ res, data: await userRiskSummary(req.params.id) }));

// ---- التقييمات
router.get("/reviews", async (req, res) => sucsessresponse({ res, data: await listReviews(req.query) }));

// ---- أجهزة المسح
router.get("/scanners", async (req, res) => sucsessresponse({ res, data: await listScanners() }));
router.post("/scanners", async (req, res) => sucsessresponse({ res, status: 201, data: await registerScanner(req.user, req.body) }));
router.patch("/scanners/:id", async (req, res) => sucsessresponse({ res, data: await updateScanner(req.params.id, req.body) }));
router.post("/scanners/:id/rotate-key", async (req, res) => sucsessresponse({ res, data: await rotateScannerKey(req.params.id) }));

export default router;
