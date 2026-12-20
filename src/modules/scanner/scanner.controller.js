import { Router } from "express";
import { sucsessresponse } from "../../common/utils/index.js";
import { getPublicKey, offlineBundle, revokedSince, scanFromDevice, scannerAuth, syncOfflineScans } from "./scanner.service.js";

// مسارات أجهزة المسح: بتتعرّف بـ x-scanner-key (مش توكن مستخدم)
const router = Router();

router.get("/public-key", async (req, res) => sucsessresponse({ res, data: getPublicKey() }));

router.use(scannerAuth());
router.get("/me", async (req, res) => {
    const { keyHash, ...device } = req.scanner.toJSON();
    return sucsessresponse({ res, data: device });
});
router.post("/scan", async (req, res) => sucsessresponse({ res, data: await scanFromDevice(req.scanner, req.body) }));
router.get("/offline-bundle", async (req, res) => {
    res.set("Cache-Control", "no-store");
    return sucsessresponse({ res, data: await offlineBundle(req.scanner, req.query) });
});
router.get("/revoked", async (req, res) => {
    res.set("Cache-Control", "no-store");
    return sucsessresponse({ res, data: await revokedSince(req.scanner, req.query) });
});
router.post("/sync", async (req, res) => sucsessresponse({ res, data: await syncOfflineScans(req.scanner, req.body) }));

export default router;
