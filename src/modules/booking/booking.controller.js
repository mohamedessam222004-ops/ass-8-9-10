import { Router } from 'express';
import { authentication } from "../../middleware/Authentication.Middleware.js";
import {
    cancelBooking,
    createBooking,
    getBooking,
    listBookings,
    listStations,
    searchTrips,
    transportCoverage
} from './booking.service.js';
import { sucsessresponse } from '../../common/utils/index.js';
import { createReview, getReview, listMyReviews } from './review.service.js';

const router =  Router();

router.use(authentication())

router.get("/stations",async(req, res ,next)=>{
    const data =await listStations(req.query)
    return sucsessresponse({res,data})
})
router.get("/transport-types",async(req, res ,next)=>{
    const data =await transportCoverage()
    return sucsessresponse({res,data})
})
router.get("/trips",async(req, res ,next)=>{
    const data =await searchTrips(req.query)
    return sucsessresponse({res,data})
})

router.post("/",async(req, res ,next)=>{
    const data =await createBooking(req.user,req.body)
    return sucsessresponse({res,status:201,data})
})
router.get("/",async(req, res ,next)=>{
    const data =await listBookings(req.user,req.query)
    return sucsessresponse({res,data})
})
router.get("/reviews/mine",async(req,res)=>sucsessresponse({res,data:await listMyReviews(req.user)}))
router.get("/:id/review",async(req,res)=>sucsessresponse({res,data:await getReview(req.user,req.params.id)}))
router.post("/:id/review",async(req,res)=>sucsessresponse({res,status:201,data:await createReview(req.user,req.params.id,req.body)}))

router.get("/:id",async(req, res ,next)=>{
    const data =await getBooking(req.user,req.params.id)
    return sucsessresponse({res,data})
})
router.patch("/:id/cancel",async(req, res ,next)=>{
    const data =await cancelBooking(req.user,req.params.id)
    return sucsessresponse({res,data})
})

export default router
