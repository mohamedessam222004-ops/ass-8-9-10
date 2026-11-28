import { Router } from "express";
import { authentication, authorization } from "../../middleware/Authentication.Middleware.js";
import { sucsessresponse } from "../../common/utils/index.js";
import { RoleEnum } from "../../common/enum/user.gender.js";
import { getWallet, listWalletTransactions, topUpWallet } from "./wallet.service.js";
import {
    addPaymentMethod,
    listPaymentMethods,
    removePaymentMethod,
    setDefaultPaymentMethod
} from "./paymentMethod.service.js";
import { getInvoice, listInvoices, renderInvoiceHtml } from "./invoice.service.js";
import { getPayment, listPayments, payBooking, paymentsSummary } from "./payment.service.js";

const router = Router();

router.use(authentication());

router.get("/wallet", async (req, res) => {
    const data = await getWallet(req.user);
    return sucsessresponse({ res, data });
});
router.get("/wallet/transactions", async (req, res) => {
    const data = await listWalletTransactions(req.user, req.query);
    return sucsessresponse({ res, data });
});
router.post("/wallet/topup", async (req, res) => {
    const { status, data } = await topUpWallet(req.user, req.body, req.get("Idempotency-Key"));
    return sucsessresponse({ res, status, data });
});

router.get("/methods", async (req, res) => {
    const data = await listPaymentMethods(req.user);
    return sucsessresponse({ res, data });
});
router.post("/methods", async (req, res) => {
    const data = await addPaymentMethod(req.user, req.body);
    return sucsessresponse({ res, status: 201, data });
});
router.patch("/methods/:id/default", async (req, res) => {
    const data = await setDefaultPaymentMethod(req.user, req.params.id);
    return sucsessresponse({ res, data });
});
router.delete("/methods/:id", async (req, res) => {
    const data = await removePaymentMethod(req.user, req.params.id);
    return sucsessresponse({ res, data });
});

router.get("/invoices", async (req, res) => {
    const data = await listInvoices(req.user, req.query);
    return sucsessresponse({ res, data });
});
router.get("/invoices/:id", async (req, res) => {
    const data = await getInvoice(req.user, req.params.id);
    return sucsessresponse({ res, data });
});
router.get("/invoices/:id/download", async (req, res) => {
    const invoice = await getInvoice(req.user, req.params.id);
    res.set("Content-Type", "text/html; charset=utf-8");
    res.set("Content-Disposition", `attachment; filename="${invoice.invoiceNumber}.html"`);
    return res.status(200).send(renderInvoiceHtml(invoice));
});

router.get("/admin/summary", authorization(RoleEnum.ADMIN), async (req, res) => {
    const data = await paymentsSummary();
    return sucsessresponse({ res, data });
});

router.post("/bookings/:bookingId/pay", async (req, res) => {
    const data = await payBooking(req.user, req.params.bookingId, req.body);
    return sucsessresponse({ res, data });
});
router.get("/", async (req, res) => {
    const data = await listPayments(req.user, req.query);
    return sucsessresponse({ res, data });
});
router.get("/:id", async (req, res) => {
    const data = await getPayment(req.user, req.params.id);
    return sucsessresponse({ res, data });
});

export default router;
