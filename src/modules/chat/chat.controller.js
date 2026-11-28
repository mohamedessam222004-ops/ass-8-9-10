import { Router } from "express";
import { authentication, rateLimit } from "../../middleware/index.js";
import { sucsessresponse } from "../../common/utils/index.js";
import { closeConversation, getConversation, giveFeedback, listConversations, sendMessage } from "./chat.service.js";

const router = Router();
router.use(authentication());

const chatLimiter = rateLimit({ windowMs: 60_000, max: 60, name: "chat" });

// { text, conversationId?, location?: { lat, lng }, action? }
router.post("/message", chatLimiter, async (req, res) => sucsessresponse({ res, data: await sendMessage(req.user, req.body) }));
router.get("/conversations", async (req, res) => sucsessresponse({ res, data: await listConversations(req.user) }));
router.get("/conversations/:id", async (req, res) => sucsessresponse({ res, data: await getConversation(req.user, req.params.id) }));
router.patch("/conversations/:id/close", async (req, res) => sucsessresponse({ res, data: await closeConversation(req.user, req.params.id) }));
router.post("/conversations/:id/feedback", async (req, res) => sucsessresponse({ res, status: 201, data: await giveFeedback(req.user, req.params.id, req.body) }));

export default router;
