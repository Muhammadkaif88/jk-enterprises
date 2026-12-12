import { Router } from "express";
import { requirePermission } from "../middleware/rbac.js";
import { nextId, readDb, writeDb } from "../data/store.js";
import { getRequestedCompanyId, resolveCompany, scopeRecords } from "../services/companyScope.js";
import { recordAudit } from "../services/auditLog.js";

export const paymentsRouter = Router();

function paymentDedupeKey(item) {
  return [
    String(item?.sourceLocalId || "").trim(),
    String(item?.paymentDate || item?.date || "").slice(0, 10),
    Number(item?.amount || 0).toFixed(2),
    String(item?.invoiceRef || "").trim().toLowerCase(),
    String(item?.customerName || item?.customer || "").trim().toLowerCase()
  ].join("|");
}

paymentsRouter.get("/", requirePermission("payments", "view"), (req, res) => {
  const db = readDb();
  res.json(scopeRecords(db.payments || [], getRequestedCompanyId(req)));
});

paymentsRouter.post("/", requirePermission("payments", "create"), (req, res) => {
  const db = readDb();
  if (!Array.isArray(db.payments)) db.payments = [];

  const company = resolveCompany(db, req.body?.companyId || getRequestedCompanyId(req) || req.user?.companyId);
  if (!company) {
    return res.status(400).json({ message: "Select a valid company before recording a payment." });
  }

  const amount = Number(req.body?.amount);
  if (!Number.isFinite(amount) || amount < 0) {
    return res.status(400).json({ message: "Enter a valid non-negative payment amount." });
  }

  const payment = {
    id: nextId(db.payments),
    companyId: company.id,
    companyName: company.name,
    customerId: req.body?.customerId ? Number(req.body.customerId) : null,
    customerName: String(req.body?.customerName || "").trim(),
    invoiceRef: String(req.body?.invoiceRef || "").trim(),
    paymentDate: String(req.body?.paymentDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
    amount,
    paymentMethod: String(req.body?.paymentMethod || "Cash").trim(),
    referenceNo: String(req.body?.referenceNo || "").trim(),
    status: ["received", "reversed", "pending"].includes(req.body?.status) ? req.body.status : "received",
    notes: String(req.body?.notes || "").trim(),
    createdBy: req.user?.id || null,
    createdAt: new Date().toISOString()
  };

  db.payments.unshift(payment);
  recordAudit(db, {
    req,
    companyId: company.id,
    moduleKey: "payments",
    action: "create",
    recordType: "payment",
    recordId: payment.id,
    summary: `Recorded payment of ₹${payment.amount} (${payment.invoiceRef || payment.customerName || "General"})`,
    afterData: payment
  });

  writeDb(db);
  res.status(201).json(payment);
});

paymentsRouter.post("/import-browser", requirePermission("payments", "create"), (req, res) => {
  const db = readDb();
  if (!Array.isArray(db.payments)) db.payments = [];

  const company = resolveCompany(db, req.body?.companyId || getRequestedCompanyId(req) || req.user?.companyId);
  if (!company) {
    return res.status(400).json({ message: "Select a valid company before importing payments." });
  }

  const rows = Array.isArray(req.body?.payments) ? req.body.payments : [];
  const existingKeys = new Set(
    db.payments
      .filter((p) => Number(p.companyId) === Number(company.id))
      .map(paymentDedupeKey)
  );

  let importedCount = 0;
  let skippedCount = 0;
  const imported = [];

  for (const item of rows) {
    const amount = Number(item?.amount);
    if (!Number.isFinite(amount) || amount < 0) {
      skippedCount += 1;
      continue;
    }
    const normalized = {
      sourceLocalId: String(item?.sourceLocalId || item?.id || "").trim(),
      customerId: item?.customerId ? Number(item.customerId) : null,
      customerName: String(item?.customerName || item?.customer || "").trim(),
      invoiceRef: String(item?.invoiceRef || "").trim(),
      paymentDate: String(item?.paymentDate || item?.date || new Date().toISOString().slice(0, 10)).slice(0, 10),
      amount,
      paymentMethod: String(item?.paymentMethod || item?.method || "Cash").trim(),
      referenceNo: String(item?.referenceNo || item?.reference || "").trim(),
      status: ["received", "reversed", "pending"].includes(item?.status) ? item.status : "received",
      notes: String(item?.notes || "").trim()
    };
    const key = paymentDedupeKey(normalized);
    if (existingKeys.has(key)) {
      skippedCount += 1;
      continue;
    }

    const record = {
      id: nextId(db.payments),
      companyId: company.id,
      companyName: company.name,
      ...normalized,
      createdBy: req.user?.id || null,
      createdAt: item?.createdAt || new Date().toISOString()
    };
    db.payments.unshift(record);
    existingKeys.add(key);
    imported.push(record);
    importedCount += 1;
  }

  if (importedCount > 0) {
    recordAudit(db, {
      req,
      companyId: company.id,
      moduleKey: "payments",
      action: "create",
      recordType: "payment_import",
      summary: `Imported ${importedCount} browser payments (${skippedCount} duplicates skipped)`
    });
    writeDb(db);
  }

  res.json({ importedCount, skippedCount, payments: imported });
});
