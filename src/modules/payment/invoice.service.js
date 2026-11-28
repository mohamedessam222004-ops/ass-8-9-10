import { QueryTypes } from "sequelize";
import { sequelize } from "../../db/connection.db.js";
import {
    bookingsegmentmodel,
    invoicemodel,
    routemodel,
    stationmodel,
    tripmodel,
    vehiclemodel
} from "../../db/model/index.js";
import { RoleEnum } from "../../common/enum/index.js";
import { BadRequestExeption, NotfoundExeption } from "../../common/exceptions/error.exceptions.js";
import { isUuid, parsePagination } from "../../common/utils/validators.js";

const nextInvoiceNumber = async (transaction) => {
    const [row] = await sequelize.query("SELECT nextval('invoice_number_seq') AS n", {
        type: QueryTypes.SELECT,
        transaction
    });
    return `INV-${new Date().getUTCFullYear()}-${String(row.n).padStart(6, "0")}`;
};

export const createInvoice = async ({ payment, user, transaction }) => {
    const segments = await bookingsegmentmodel.findAll({
        where: { bookingId: payment.bookingId },
        order: [["position", "ASC"]],
   include: [
    {
        model: tripmodel,
        as: "trip",
        include: [
            { model: routemodel, as: "route" },
            { model: vehiclemodel, as: "vehicle", attributes: ["type", "number"] }
        ]
    }
],
transaction
});
const items = segments.map((segment) => ({
    position: segment.position,
    description: segment.trip.route.nameEn,
    transportType: segment.trip.route.transportType ?? segment.trip.vehicle?.type ?? null,
    departureTime: segment.trip.startTime,
    seatNumber: segment.seatNumber,
    price: segment.price
}));
    return await invoicemodel.create(
        {
            invoiceNumber: await nextInvoiceNumber(transaction),
            paymentId: payment.id,
            bookingId: payment.bookingId,
            userId: payment.userId,
            totalAmount: payment.amount,
            currency: payment.currency,
            issuedAt: new Date(),
            items,
            billedTo: { name: user.username ?? null, email: user.email ?? null }
        },
        { transaction }
    );
};

export const listInvoices = async (user, query = {}) => {
    const { page, limit, offset } = parsePagination(query);
    const { rows, count } = await invoicemodel.findAndCountAll({
        where: { userId: user.id },
        order: [["issuedAt", "DESC"]],
        limit,
        offset
    });
    return { total: count, page, limit, invoices: rows };
};

export const getInvoice = async (user, invoiceId) => {
    if (!isUuid(invoiceId)) throw BadRequestExeption("invalid invoice id");

    const invoice = await invoicemodel.findByPk(invoiceId);
    if (!invoice || (invoice.userId !== user.id && user.role < RoleEnum.ADMIN)) {
        throw NotfoundExeption("Invoice not found");
    }
    return invoice;
};

const esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const renderInvoiceHtml = (invoice) => {
    const rows = (invoice.items ?? [])
        .map(
            (item) => `<tr>
<td>${esc(item.position)}</td><td>${esc(item.description)}</td><td>${esc(item.transportType)}</td>
<td>${esc(item.departureTime)}</td><td>${esc(item.seatNumber)}</td><td>${esc(Number(item.price).toFixed(2))}</td></tr>`
        )
        .join("");

    return `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(invoice.invoiceNumber)}</title>
<style>body{font-family:Arial,sans-serif;max-width:800px;margin:2rem auto;padding:0 1rem}
table{width:100%;border-collapse:collapse}td,th{border:1px solid #ccc;padding:6px;text-align:start}
.void{color:#b00020;font-weight:bold}</style></head><body>
<h1>فاتورة / Invoice ${esc(invoice.invoiceNumber)}</h1>
<p>التاريخ / Date: ${esc(new Date(invoice.issuedAt).toISOString())}</p>
<p>العميل / Billed to: ${esc(invoice.billedTo?.name)} (${esc(invoice.billedTo?.email)})</p>
${invoice.status === "void" ? '<p class="void">ملغاة / VOID (refunded)</p>' : ""}
<table><thead><tr><th>#</th><th>الرحلة / Trip</th><th>النوع / Type</th><th>الموعد / Departure</th><th>المقعد / Seat</th><th>السعر / Price</th></tr></thead>
<tbody>${rows}</tbody></table>
<h3>الإجمالي / Total: ${esc(Number(invoice.totalAmount).toFixed(2))} ${esc(invoice.currency)}</h3>
</body></html>`;
};
