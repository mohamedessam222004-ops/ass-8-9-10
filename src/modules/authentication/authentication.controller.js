import { Router } from 'express';
import {
    changePassword,
    forgotPassword,
    listSessions,
    login,
    logout,
    logoutAll,
    refreshTokens,
    registerDevice,
    removeDevice,
    resetPassword,
    revokeSession,
    signup,
    signupWithGmail
} from './authentication.service.js';
import { sucsessresponse } from '../../common/utils/index.js';
import { authentication } from '../../middleware/Authentication.Middleware.js';
import { rateLimit } from '../../middleware/rateLimit.middleware.js';
import { tokenTypeEnum } from '../../common/enum/security.enum.js';
import { AUTH_RATE_LIMIT_PER_MINUTE } from '../config.js';

const router = Router();

const issuerOf = (req) => `${req.protocol}://${req.host}`;

const authLimiter = rateLimit({ windowMs: 60_000, max: AUTH_RATE_LIMIT_PER_MINUTE, name: "auth" });

router.post("/signup", authLimiter, async (req, res) => {
    const data = await signup(req.body);
    return sucsessresponse({ res, status: 201, data });
});

router.post("/signup-with-gmail", authLimiter, async (req, res) => {
    const { status, data } = await signupWithGmail(req.body, issuerOf(req), req.headers["user-agent"]);
    return sucsessresponse({ res, status, data });
});

router.post("/login", authLimiter, async (req, res) => {
    const data = await login(req.body, issuerOf(req), req.headers["user-agent"]);
    return sucsessresponse({ res, data });
});

router.post("/refresh-token", authLimiter, authentication(tokenTypeEnum.REFRESH), async (req, res) => {
    const data = await refreshTokens(req.user, req.payload, req.authSession, issuerOf(req));
    return sucsessresponse({ res, data });
});

router.post("/logout", authentication(), async (req, res) => {
    const data = await logout(req.payload);
    return sucsessresponse({ res, data });
});
router.post("/logout-all", authentication(), async (req, res) => {
    const data = await logoutAll(req.user);
    return sucsessresponse({ res, data });
});
router.get("/sessions", authentication(), async (req, res) => {
    const data = await listSessions(req.user, req.payload.sid);
    return sucsessresponse({ res, data });
});
router.delete("/sessions/:id", authentication(), async (req, res) => {
    const data = await revokeSession(req.user, req.params.id);
    return sucsessresponse({ res, data });
});

router.patch("/change-password", authLimiter, authentication(), async (req, res) => {
    const data = await changePassword(req.user, req.payload.sid, req.body);
    return sucsessresponse({ res, data });
});
router.post("/forgot-password", authLimiter, async (req, res) => {
    const data = await forgotPassword(req.body);
    return sucsessresponse({ res, data });
});
router.post("/reset-password", authLimiter, async (req, res) => {
    const data = await resetPassword(req.body);
    return sucsessresponse({ res, data });
});

router.post("/devices", authentication(), async (req, res) => {
    const { status, data } = await registerDevice(req.user, req.body);
    return sucsessresponse({ res, status, data });
});
router.delete("/devices/:id", authentication(), async (req, res) => {
    const data = await removeDevice(req.user, req.params.id);
    return sucsessresponse({ res, data });
});

export default router;
