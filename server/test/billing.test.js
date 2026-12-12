import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupTestEnv, startServer, client } from "./helpers.js";
import { buildInvoiceHtml, formatInvoiceDate } from "../../client/src/invoicePdf.js";

setupTestEnv();
const { server, base } = await startServer();
const api = client(base);
let adminToken;

before(async () => {
  const login = await api.post("/auth/login", { email: "owner@jkcompy.local", password: "Admin-Test-Pass-1" });
  assert.equal(login.status, 200);
  adminToken = login.body.token;
});

after(() => server.close());

describe("billing invoices and Edukkit PDF template", () => {
  it("creates a paid invoice with line items, computes totals including shipping, and logs finance income", async () => {
    const res = await api.post(
      "/billing",
      {
        companyId: 1,
        customerName: "Diyan",
        customerPhone: "+91 97460 80431",
        customerAddress: "1st floor, Moochikkal, NH 66, Randathani, Keralam 676510",
        invoiceDate: "2026-12-04",
        dueDate: "2026-12-04",
        status: "Paid",
        discount: 0,
        shipping: 0,
        paidAmount: 3284,
        lineItems: [
          { description: "3.7V 18650 LI-ION BATTERY", price: 70, qty: 4, total: 280 },
          { description: "D1 MINI ESP8266", price: 270, qty: 2, total: 540 },
          { description: "SERVICE CHARGE + TA", price: 2100, qty: 1, total: 2100 },
          { description: "MISC PARTS", price: 364, qty: 1, total: 364 }
        ]
      },
      { token: adminToken }
    );

    assert.equal(res.status, 201);
    assert.equal(res.body.subtotal, 3284);
    assert.equal(res.body.amount, 3284);
    assert.equal(res.body.balanceDue, 0);
    assert.ok(res.body.financeLogId, "paid invoice should log a finance income entry");
    assert.match(String(res.body.invoiceNumber), /^\d{4}\d{4}$/);
  });

  it("does not log finance income for a Draft invoice", async () => {
    const res = await api.post(
      "/billing",
      {
        companyId: 1,
        customerName: "Draft Client",
        invoiceDate: "2026-12-05",
        status: "Draft",
        lineItems: [{ description: "BUZZER", price: 20, qty: 2, total: 40 }]
      },
      { token: adminToken }
    );

    assert.equal(res.status, 201);
    assert.equal(res.body.amount, 40);
    assert.equal(res.body.financeLogId, undefined);
  });

  it("renders the Edukkit PDF invoice HTML with formatted dates, columns, payment method, and escaped text", () => {
    assert.equal(formatInvoiceDate("2026-12-04"), "DEC 4, 2026");

    const html = buildInvoiceHtml(
      {
        invoiceNumber: "2026040",
        invoiceDate: "2026-12-04",
        dueDate: "2026-12-04",
        customerName: "DIYAN <script>alert(1)</script>",
        customerPhone: "+91 97460 80431",
        customerAddress: "Randathani, Kerala",
        discount: 500,
        subtotal: 3284,
        amount: 2784,
        paidAmount: 2784,
        lineItems: [
          { description: "3.7V 18650 LI-ION BATTERY", price: 70, qty: 4, total: 280 }
        ]
      },
      {
        name: "Edukkit",
        code: "edukkit",
        address: "Raihsoft Technologies Karaya\n1st Floor Pandikkad",
        city: "Malappuram",
        state: "Kerala",
        pinCode: "676521",
        country: "India",
        bankName: "Test Bank",
        accountNumber: "000111222",
        ifsc: "TEST0001",
        upiId: "test@bank",
        email: "edukkitofficial@gmail.com"
      }
    );

    assert.ok(html.includes("INVOICE # 2026040"));
    assert.ok(html.includes("INVOICE DATE: DEC 4, 2026"));
    assert.ok(html.includes("DUE DATE: DEC 4, 2026"));
    assert.ok(html.includes("SUB-TOTAL"));
    assert.ok(html.includes("DISCOUNT"));
    assert.ok(html.includes("₹500"));
    assert.equal(html.includes("-₹500"), false);
    assert.ok(html.includes("PAYMENT METHOD"));
    assert.ok(html.includes("Test Bank"));
    assert.ok(html.includes("000111222"));
    assert.ok(html.includes("TEST0001"));
    assert.ok(html.includes("test@bank"));
    assert.ok(html.includes("Malappuram Kerala 676521"));
    assert.ok(html.includes("THANK YOU FOR YOUR BUSINESS"));
    assert.ok(html.includes("data:image/png;base64,"), "should embed official Edukkit PNG logo");
    assert.ok(html.includes("₹2,784"));
    assert.equal(html.includes("<script>alert(1)</script>"), false, "HTML must escape customer input");
  });
});
