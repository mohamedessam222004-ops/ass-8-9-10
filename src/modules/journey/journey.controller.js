import { Router } from "express";
import { authentication, authorization } from "../../middleware/Authentication.Middleware.js";
import { sucsessresponse } from "../../common/utils/index.js";
import { RoleEnum } from "../../common/enum/user.gender.js";
import { bookJourney, listLines, searchJourneys, suggestPlaces } from "./journey.service.js";
import { aiHealth, recommendJourneys } from "./ai.service.js";
import { getPassByBooking, listMyPasses, listPassScans, scanPass } from "./pass.service.js";

const router = Router();
// عام: الخطوط والمحطات (عشان صفحة الخدمات تشتغل من غير تسجيل دخول)
router.get("/lines", async (req, res) => {
    res.set("Cache-Control", "public, max-age=300");
    return sucsessresponse({ res, data: await listLines(req.query) });
});
router.use(authentication());

router.get("/places", async (req, res) => sucsessresponse({ res, data: await suggestPlaces(req.query) }));
router.post("/search", async (req, res) => sucsessresponse({ res, data: await searchJourneys(req.user, req.body) }));
router.post("/recommend", async (req, res) => sucsessresponse({ res, data: await recommendJourneys(req.user, req.body) }));
router.get("/recommend/health", async (req, res) => sucsessresponse({ res, data: await aiHealth() }));
router.post("/book", async (req, res) => sucsessresponse({ res, status: 201, data: await bookJourney(req.user, req.body) }));

router.get("/pass", async (req, res) => sucsessresponse({ res, data: await listMyPasses(req.user) }));
router.get("/pass/booking/:bookingId", async (req, res) => {
    const data = await getPassByBooking(req.user, req.params.bookingId, { format: req.query.format });
    if (data.png) {
        res.set("Cache-Control", "no-store");
        return res.type("png").send(data.png);
    }
    return sucsessresponse({ res, data });
});

router.post("/pass/scan", authorization(RoleEnum.ADMIN), async (req, res) => sucsessresponse({ res, data: await scanPass(req.user, req.body) }));
router.get("/pass/scans", authorization(RoleEnum.ADMIN), async (req, res) => sucsessresponse({ res, data: await listPassScans(req.query) }));

export default router;
