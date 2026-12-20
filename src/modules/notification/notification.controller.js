import { Router } from 'express';
import { authentication } from "../../middleware/Authentication.Middleware.js";
import { sucsessresponse } from '../../common/utils/index.js';
import { clearNotifications, listNotifications, markAllRead, markRead, unreadCount } from './notification.service.js';

// the bell: list (newest first) + unread count, mark one / all as read, clear
const router = Router();
router.use(authentication())
router.get("/", async (req, res) => sucsessresponse({ res, data: await listNotifications(req.user, req.query) }))
router.get("/unread-count", async (req, res) => sucsessresponse({ res, data: await unreadCount(req.user) }))
router.patch("/read-all", async (req, res) => sucsessresponse({ res, data: await markAllRead(req.user) }))
router.patch("/:id/read", async (req, res) => sucsessresponse({ res, data: await markRead(req.user, req.params.id) }))
router.delete("/", async (req, res) => sucsessresponse({ res, data: await clearNotifications(req.user) }))

export default router
