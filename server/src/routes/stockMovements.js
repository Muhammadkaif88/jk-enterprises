import { Router } from "express";
import { requirePermission } from "../middleware/rbac.js";
import { nextId, readDb, writeDb } from "../data/store.js";
import { getRequestedCompanyId, resolveCompany, scopeRecords } from "../services/companyScope.js";

export const stockMovementsRouter = Router();

function movementDedupeKey(m) {
  return [
    String(m?.sourceLocalId || "").trim(),
    String(m?.createdAt || m?.timestamp || "").slice(0, 19),
    String(m?.itemName || "").trim().toLowerCase(),
    String(m?.movementType || m?.type || "").toLowerCase(),
    Number(m?.quantityDelta ?? m?.delta ?? 0).toString()
  ].join("|");
}

stockMovementsRouter.get("/", requirePermission("inventory", "view"), (req, res) => {
  const db = readDb();
  res.json(scopeRecords(db.stockMovements || [], getRequestedCompanyId(req)));
});

stockMovementsRouter.post("/", requirePermission("inventory", "edit"), (req, res) => {
  const db = readDb();
  if (!Array.isArray(db.stockMovements)) db.stockMovements = [];

  const company = resolveCompany(db, req.body?.companyId || getRequestedCompanyId(req) || req.user?.companyId);
  if (!company) {
    return res.status(400).json({ message: "Select a valid company before logging stock movement." });
  }

  const quantityDelta = Number(req.body?.quantityDelta);
  if (!Number.isFinite(quantityDelta)) {
    return res.status(400).json({ message: "Valid quantityDelta is required." });
  }

  const entry = {
    id: nextId(db.stockMovements),
    companyId: company.id,
    companyName: company.name,
    inventoryItemId: String(req.body?.inventoryItemId || ""),
    itemName: String(req.body?.itemName || "").trim(),
    movementType: String(req.body?.movementType || "adjustment").trim(),
    quantityDelta,
    prevQty: req.body?.prevQty !== undefined ? Number(req.body.prevQty) : null,
    newQty: req.body?.newQty !== undefined ? Number(req.body.newQty) : null,
    referenceType: String(req.body?.referenceType || "manual").trim(),
    referenceId: String(req.body?.referenceId || "").trim(),
    reason: String(req.body?.reason || "").trim(),
    createdBy: req.user?.id || null,
    createdByName: req.user?.fullName || req.user?.email || "system",
    createdAt: new Date().toISOString()
  };

  db.stockMovements.unshift(entry);
  writeDb(db);
  res.status(201).json(entry);
});

stockMovementsRouter.post("/import-browser", requirePermission("inventory", "create"), (req, res) => {
  const db = readDb();
  if (!Array.isArray(db.stockMovements)) db.stockMovements = [];

  const company = resolveCompany(db, req.body?.companyId || getRequestedCompanyId(req) || req.user?.companyId);
  if (!company) {
    return res.status(400).json({ message: "Select a valid company before importing stock logs." });
  }

  const rows = Array.isArray(req.body?.movements) ? req.body.movements : [];
  const existingKeys = new Set(
    db.stockMovements
      .filter((m) => Number(m.companyId) === Number(company.id))
      .map(movementDedupeKey)
  );

  let importedCount = 0;
  let skippedCount = 0;

  for (const item of rows) {
    const normalized = {
      sourceLocalId: String(item?.sourceLocalId || item?.id || "").trim(),
      inventoryItemId: String(item?.inventoryItemId || item?.itemId || ""),
      itemName: String(item?.itemName || item?.partName || "").trim(),
      movementType: String(item?.movementType || item?.type || "adjustment").trim(),
      quantityDelta: Number(item?.quantityDelta ?? item?.delta ?? item?.qty ?? 0),
      prevQty: item?.prevQty !== undefined ? Number(item.prevQty) : null,
      newQty: item?.newQty !== undefined ? Number(item.newQty) : null,
      referenceType: String(item?.referenceType || "browser_import").trim(),
      referenceId: String(item?.referenceId || "").trim(),
      reason: String(item?.reason || item?.note || "").trim(),
      createdAt: item?.createdAt || item?.timestamp || new Date().toISOString()
    };
    const key = movementDedupeKey(normalized);
    if (!normalized.itemName || existingKeys.has(key)) {
      skippedCount += 1;
      continue;
    }

    db.stockMovements.unshift({
      id: nextId(db.stockMovements),
      companyId: company.id,
      companyName: company.name,
      ...normalized,
      createdBy: req.user?.id || null,
      createdByName: String(item?.user || req.user?.fullName || "Browser Import")
    });
    existingKeys.add(key);
    importedCount += 1;
  }

  if (importedCount > 0) {
    writeDb(db);
  }

  res.json({ importedCount, skippedCount });
});
