import { Router } from 'express';
import { sucsessresponse } from '../../common/utils/index.js';


const router =  Router();
router.post("/blog",(req, res ,next)=>{
    return sucsessresponse({res ,status:201})
})



export default router
