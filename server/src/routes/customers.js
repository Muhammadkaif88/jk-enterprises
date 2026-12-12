import { Router } from "express";
import { requirePermission } from "../middleware/rbac.js";
import { nextId, readDb, writeDb } from "../data/store.js";
import {
  assertRecordInScope,
  getRequestedCompanyId,
  resolveCompany,
  scopeRecords
} from "../services/companyScope.js";
import { recordAudit } from "../services/auditLog.js";

export const customersRouter = Router();

function normalizeCustomerKey(name, phone) {
  return `${String(name || "").trim().toLowerCase()}|${String(phone || "").replace(/\s+/g, "").toLowerCase()}`;
}

customersRouter.get("/", requirePermission("customers", "view"), (req, res) => {
  const db = readDb();
  const active = (db.customers || []).filter((entry) => !entry.isDeleted);
  res.json(scopeRecords(active, getRequestedCompanyId(req)));
});

customersRouter.post("/", requirePermission("customers", "create"), (req, res) => {
  const db = readDb();
  if (!Array.isArray(db.customers)) db.customers = [];

  const company = resolveCompany(db, req.body?.companyId || getRequestedCompanyId(req) || req.user?.companyId);
  if (!company) {
    return res.status(400).json({ message: "Select a valid company before creating a customer." });
  }

  const name = String(req.body?.name || "").trim();
  if (!name) {
    return res.status(400).json({ message: "Customer name is required." });
  }

  const id = nextId(db.customers);
  const prefix = String(db.systemSettings?.customerPrefix || "CUST-");
  const requestedCode = String(req.body?.customerCode || "").trim();
  const customerCode = requestedCode || `${prefix}${String(id).padStart(4, "0")}`;

  if (
    db.customers.some(
      (c) =>
        !c.isDeleted &&
        Number(c.companyId) === Number(company.id) &&
        String(c.customerCode).toLowerCase() === customerCode.toLowerCase()
    )
  ) {
    return res.status(409).json({ message: `Customer code "${customerCode}" already exists.` });
  }

  const now = new Date().toISOString();
  const customer = {
    id,
    companyId: company.id,
    companyName: company.name,
    customerCode,
    name,
    customerType: String(req.body?.customerType || req.body?.type || "individual").trim(),
    contactPerson: String(req.body?.contactPerson || "").trim(),
    phone: String(req.body?.phone || "").trim(),
    email: String(req.body?.email || "").trim(),
    address: String(req.body?.address || "").trim(),
    gstNumber: String(req.body?.gstNumber || "").trim(),
    category: String(req.body?.category || "").trim(),
    notes: String(req.body?.notes || "").trim(),
    version: 1,
    createdBy: req.user?.id || null,
    createdAt: now,
    updatedAt: now
  };

  db.customers.unshift(customer);
  recordAudit(db, {
    req,
    companyId: company.id,
    moduleKey: "customers",
    action: "create",
    recordType: "customer",
    recordId: customer.id,
    summary: `Created customer ${customer.name} (${customer.customerCode})`,
    afterData: customer
  });

  writeDb(db);
  res.status(201).json(customer);
});

customersRouter.put("/:id", requirePermission("customers", "edit"), (req, res) => {
  const db = readDb();
  const id = Number(req.params.id);
  const customer = (db.customers || []).find((c) => Number(c.id) === id && !c.isDeleted);
  if (!customer) {
    return res.status(404).json({ message: "Customer not found." });
  }

  const scopedCompanyId = getRequestedCompanyId(req);
  if (!assertRecordInScope(res, customer, scopedCompanyId)) {
    return;
  }

  if (req.body?.version !== undefined && Number(req.body.version) !== Number(customer.version || 1)) {
    return res.status(409).json({
      message: "This customer record was updated by someone else. Please refresh before saving.",
      currentVersion: customer.version || 1
    });
  }

  const before = { ...customer };
  const nextName = req.body?.name !== undefined ? String(req.body.name || "").trim() : customer.name;
  if (!nextName) {
    return res.status(400).json({ message: "Customer name cannot be empty." });
  }

  Object.assign(customer, {
    name: nextName,
    customerCode: req.body?.customerCode !== undefined ? String(req.body.customerCode).trim() || customer.customerCode : customer.customerCode,
    customerType: req.body?.customerType !== undefined ? String(req.body.customerType).trim() : customer.customerType,
    contactPerson: req.body?.contactPerson !== undefined ? String(req.body.contactPerson).trim() : customer.contactPerson,
    phone: req.body?.phone !== undefined ? String(req.body.phone).trim() : customer.phone,
    email: req.body?.email !== undefined ? String(req.body.email).trim() : customer.email,
    address: req.body?.address !== undefined ? String(req.body.address).trim() : customer.address,
    gstNumber: req.body?.gstNumber !== undefined ? String(req.body.gstNumber).trim() : customer.gstNumber,
    category: req.body?.category !== undefined ? String(req.body.category).trim() : customer.category,
    notes: req.body?.notes !== undefined ? String(req.body.notes).trim() : customer.notes,
    version: Number(customer.version || 1) + 1,
    updatedBy: req.user?.id || null,
    updatedAt: new Date().toISOString()
  });

  recordAudit(db, {
    req,
    companyId: customer.companyId,
    moduleKey: "customers",
    action: "edit",
    recordType: "customer",
    recordId: customer.id,
    summary: `Updated customer ${customer.name}`,
    beforeData: before,
    afterData: customer
  });

  writeDb(db);
  res.json(customer);
});

customersRouter.delete("/:id", requirePermission("customers", "delete"), (req, res) => {
  const db = readDb();
  const id = Number(req.params.id);
  const customer = (db.customers || []).find((c) => Number(c.id) === id && !c.isDeleted);
  if (!customer) {
    return res.status(404).json({ message: "Customer not found." });
  }

  const scopedCompanyId = getRequestedCompanyId(req);
  if (!assertRecordInScope(res, customer, scopedCompanyId)) {
    return;
  }

  customer.isDeleted = true;
  customer.deletedAt = new Date().toISOString();
  customer.deletedBy = req.user?.email || "system";

  recordAudit(db, {
    req,
    companyId: customer.companyId,
    moduleKey: "customers",
    action: "delete",
    recordType: "customer",
    recordId: customer.id,
    summary: `Moved customer ${customer.name} to Recycle Bin`
  });

  writeDb(db);
  res.status(204).send();
});

customersRouter.post("/import-browser", requirePermission("customers", "create"), (req, res) => {
  const db = readDb();
  if (!Array.isArray(db.customers)) db.customers = [];

  const company = resolveCompany(db, req.body?.companyId || getRequestedCompanyId(req) || req.user?.companyId);
  if (!company) {
    return res.status(400).json({ message: "Select a valid company before importing customers." });
  }

  const rows = Array.isArray(req.body?.customers) ? req.body.customers : [];
  const existingCodes = new Set(
    db.customers
      .filter((c) => Number(c.companyId) === Number(company.id) && c.customerCode)
      .map((c) => String(c.customerCode).toLowerCase())
  );
  const existingKeys = new Set(
    db.customers
      .filter((c) => Number(c.companyId) === Number(company.id))
      .map((c) => normalizeCustomerKey(c.name, c.phone))
  );

  let importedCount = 0;
  let skippedCount = 0;
  const imported = [];
  const prefix = String(db.systemSettings?.customerPrefix || "CUST-");

  for (const item of rows) {
    const name = String(item?.name || "").trim();
    if (!name) {
      skippedCount += 1;
      continue;
    }
    const phone = String(item?.phone || "").trim();
    const rawCode = String(item?.customerCode || item?.id || "").trim();
    const key = normalizeCustomerKey(name, phone);
    if ((rawCode && existingCodes.has(rawCode.toLowerCase())) || existingKeys.has(key)) {
      skippedCount += 1;
      continue;
    }

    const id = nextId(db.customers);
    const customerCode = rawCode || `${prefix}${String(id).padStart(4, "0")}`;
    const record = {
      id,
      companyId: company.id,
      companyName: company.name,
      customerCode,
      name,
      customerType: String(item?.customerType || item?.type || "individual").trim(),
      contactPerson: String(item?.contactPerson || "").trim(),
      phone,
      email: String(item?.email || "").trim(),
      address: String(item?.address || "").trim(),
      gstNumber: String(item?.gstNumber || "").trim(),
      category: String(item?.category || "").trim(),
      notes: String(item?.notes || "").trim(),
      version: 1,
      createdBy: req.user?.id || null,
      createdAt: item?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    db.customers.unshift(record);
    existingCodes.add(customerCode.toLowerCase());
    existingKeys.add(key);
    imported.push(record);
    importedCount += 1;
  }

  if (importedCount > 0) {
    recordAudit(db, {
      req,
      companyId: company.id,
      moduleKey: "customers",
      action: "create",
      recordType: "customer_import",
      summary: `Imported ${importedCount} browser customers (${skippedCount} duplicates skipped)`
    });
    writeDb(db);
  }

  res.json({ importedCount, skippedCount, customers: imported });
});
