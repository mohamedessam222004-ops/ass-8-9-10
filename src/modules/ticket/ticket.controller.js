import { Router } from "express";
import { authentication, authorization } from "../../middleware/Authentication.Middleware.js";
import { sucsessresponse } from "../../common/utils/index.js";
import { RoleEnum } from "../../common/enum/user.gender.js";
import { getTicket, getTicketQr, listMyTickets, listScanLogs, scanTicket } from "./ticket.service.js";

const router = Router();

router.use(authentication());

router.post("/scan", authorization(RoleEnum.ADMIN), async (req, res) => {
    const data = await scanTicket(req.user, req.body);
    return sucsessresponse({ res, data });
});
router.get("/scans", authorization(RoleEnum.ADMIN), async (req, res) => {
    const data = await listScanLogs(req.query);
    return sucsessresponse({ res, data });
});

router.get("/", async (req, res) => {
    const data = await listMyTickets(req.user, req.query);
    return sucsessresponse({ res, data });
});
router.get("/:id", async (req, res) => {
    const data = await getTicket(req.user, req.params.id);
    return sucsessresponse({ res, data });
});
router.get("/:id/qr", async (req, res) => {
    const data = await getTicketQr(req.user, req.params.id, { format: req.query.format });
    if (data.png) {
        res.set("Cache-Control", "no-store");
        return res.type("png").send(data.png);
    }
    return sucsessresponse({ res, data });
});

export default router;
