import { Router } from "express";
import { authentication } from "../../middleware/Authentication.Middleware.js";
import { sucsessresponse } from "../../common/utils/index.js";
import { bookTrains, listStations, listTrains, railDetails, searchTrains, seatMap } from "./rail.service.js";

// ENR train booking. Stations, train list, search and seat maps are public (the page works before sign-in);
// booking and ticket details need a signed-in user.
const router = Router();
router.get("/stations", (req, res) => {
    res.set("Cache-Control", "public, max-age=300");
    return sucsessresponse({ res, data: listStations() });
});
router.get("/trains", (req, res) => sucsessresponse({ res, data: listTrains(req.query) }));
router.get("/search", async (req, res) => sucsessresponse({ res, data: await searchTrains(req.query) }));
router.get("/seats", async (req, res) => sucsessresponse({ res, data: await seatMap(req.query) }));

router.use(authentication());
router.post("/book", async (req, res) => sucsessresponse({ res, status: 201, data: await bookTrains(req.user, req.body) }));
router.get("/bookings/:bookingId", async (req, res) => sucsessresponse({ res, data: await railDetails(req.user, req.params.bookingId) }));

export default router;
