import { Router } from 'express';
import { authentication, authorization } from "../../middleware/Authentication.Middleware.js";
import { listUsers, profile,setUserStatus,updateProfile } from './user.service.js'
import { refreshTokens } from '../authentication/authentication.service.js'
import { sucsessresponse } from '../../common/utils/index.js';
import { tokenTypeEnum } from '../../common/enum/security.enum.js';
import { RoleEnum } from '../../common/enum/user.gender.js';
import { addFavorite, listFavorites, removeFavorite, updateFavorite } from './favorite.service.js';

const router =  Router();
router.get("/",authentication(),async(req, res ,next)=>{
    const data =await profile(req.user)
    return sucsessresponse({res,data})
})
router.patch("/",authentication(),authorization(RoleEnum.USER),async(req, res ,next)=>{
    const data =await updateProfile(req.user,req.body)
    return sucsessresponse({res,data})
})
router.post("/rotate-token",authentication(tokenTypeEnum.REFRESH),async(req, res ,next)=>{
    const data =await refreshTokens(req.user,req.payload,req.authSession,`${req.protocol}://${req.host}`)
    return sucsessresponse({res,data})
})

router.get("/all",authentication(),authorization(RoleEnum.ADMIN),async(req, res ,next)=>{
    const data =await listUsers(req.query)
    return sucsessresponse({res,data})
})
router.patch("/:id/status",authentication(),authorization(RoleEnum.ADMIN),async(req, res ,next)=>{
    const data =await setUserStatus(req.user,req.params.id,req.body?.isActive)
    return sucsessresponse({res,data})
})
// ---- الأماكن المفضلة
router.get("/favorites",authentication(),async(req,res)=>sucsessresponse({res,data:await listFavorites(req.user)}))
router.post("/favorites",authentication(),async(req,res)=>sucsessresponse({res,status:201,data:await addFavorite(req.user,req.body)}))
router.patch("/favorites/:id",authentication(),async(req,res)=>sucsessresponse({res,data:await updateFavorite(req.user,req.params.id,req.body)}))
router.delete("/favorites/:id",authentication(),async(req,res)=>sucsessresponse({res,data:await removeFavorite(req.user,req.params.id)}))
export default router
