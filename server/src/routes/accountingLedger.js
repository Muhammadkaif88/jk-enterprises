import { Router } from "express";
import { requirePermission } from "../middleware/rbac.js";
import { nextId, readDb, writeDb } from "../data/store.js";
import { getRequestedCompanyId, resolveCompany, scopeRecords } from "../services/companyScope.js";

export const accountingLedgerRouter = Router();

function ledgerDedupeKey(l) {
  return [
    String(l?.sourceLocalId || "").trim(),
    String(l?.entryDate || l?.date || "").slice(0, 10),
    String(l?.reference || "").trim().toLowerCase(),
    String(l?.description || "").trim().toLowerCase(),
    Number(l?.debit || 0).toFixed(2),
    Number(l?.credit || 0).toFixed(2)
  ].join("|");
}

accountingLedgerRouter.get("/", requirePermission("accounting", "view"), (req, res) => {
  const db = readDb();
  res.json(scopeRecords(db.accountingLedger || [], getRequestedCompanyId(req)));
});

accountingLedgerRouter.post("/", requirePermission("accounting", "create"), (req, res) => {
  const db = readDb();
  if (!Array.isArray(db.accountingLedger)) db.accountingLedger = [];

  const company = resolveCompany(db, req.body?.companyId || getRequestedCompanyId(req) || req.user?.companyId);
  if (!company) {
    return res.status(400).json({ message: "Select a valid company before adding a ledger entry." });
  }

  const description = String(req.body?.description || "").trim();
  if (!description) {
    return res.status(400).json({ message: "Description is required for ledger entry." });
  }

  const entry = {
    id: nextId(db.accountingLedger),
    companyId: company.id,
    companyName: company.name,
    entryDate: String(req.body?.entryDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
    reference: String(req.body?.reference || "").trim(),
    partyName: String(req.body?.partyName || "").trim(),
    description,
    debit: Number(req.body?.debit || 0),
    credit: Number(req.body?.credit || 0),
    paymentMethod: String(req.body?.paymentMethod || "").trim(),
    sourceModule: String(req.body?.sourceModule || "billing").trim(),
    createdBy: req.user?.id || null,
    createdAt: new Date().toISOString()
  };

  db.accountingLedger.unshift(entry);
  writeDb(db);
  res.status(201).json(entry);
});

accountingLedgerRouter.post("/import-browser", requirePermission("accounting", "create"), (req, res) => {
  const db = readDb();
  if (!Array.isArray(db.accountingLedger)) db.accountingLedger = [];

  const company = resolveCompany(db, req.body?.companyId || getRequestedCompanyId(req) || req.user?.companyId);
  if (!company) {
    return res.status(400).json({ message: "Select a valid company before importing ledger entries." });
  }

  const rows = Array.isArray(req.body?.entries) ? req.body.entries : [];
  const existingKeys = new Set(
    db.accountingLedger
      .filter((l) => Number(l.companyId) === Number(company.id))
      .map(ledgerDedupeKey)
  );

  let importedCount = 0;
  let skippedCount = 0;

  for (const item of rows) {
    const description = String(item?.description || item?.details || "").trim();
    if (!description) {
      skippedCount += 1;
      continue;
    }
    const normalized = {
      sourceLocalId: String(item?.sourceLocalId || item?.id || "").trim(),
      entryDate: String(item?.entryDate || item?.date || new Date().toISOString().slice(0, 10)).slice(0, 10),
      reference: String(item?.reference || "").trim(),
      partyName: String(item?.partyName || item?.party || "").trim(),
      description,
      debit: Number(item?.debit || 0),
      credit: Number(item?.credit || 0),
      paymentMethod: String(item?.paymentMethod || item?.method || "").trim(),
      sourceModule: String(item?.sourceModule || "browser_import").trim()
    };
    const key = ledgerDedupeKey(normalized);
    if (existingKeys.has(key)) {
      skippedCount += 1;
      continue;
    }

    db.accountingLedger.unshift({
      id: nextId(db.accountingLedger),
      companyId: company.id,
      companyName: company.name,
      ...normalized,
      createdBy: req.user?.id || null,
      createdAt: item?.createdAt || new Date().toISOString()
    });
    existingKeys.add(key);
    importedCount += 1;
  }

  if (importedCount > 0) {
    writeDb(db);
  }

  res.json({ importedCount, skippedCount });
});
