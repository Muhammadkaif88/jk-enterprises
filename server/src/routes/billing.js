import { Router } from "express";
import { requirePermission } from "../middleware/rbac.js";
import { nextId, readDb, writeDb } from "../data/store.js";
import { getRequestedCompanyId, resolveCompany, scopeRecords } from "../services/companyScope.js";

export const billingRouter = Router();

function normalizeText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function getNextInvoiceNumber(db) {
  const currentYear = new Date().getFullYear();
  const currentYearPrefix = String(currentYear);

  const existingNumbers = db.billing
    .map((entry) => String(entry.invoiceNumber || ""))
    .map((value) => value.replace(/\D/g, ""))
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value) && value > 0);

  const yearScoped = existingNumbers.filter((value) => String(value).startsWith(currentYearPrefix));
  const maxNumber = yearScoped.length ? Math.max(...yearScoped) : Number(`${currentYearPrefix}0000`);
  return String(maxNumber + 1);
}

function normalizeLineItems(items = []) {
  return items.map((item) => ({
    inventoryId: item.inventoryId !== undefined && item.inventoryId !== null && item.inventoryId !== ""
      ? Number(item.inventoryId)
      : null,
    description: item.description || "",
    qty: Number(item.qty || 0),
    price: Number(item.price || 0),
    total: Number(item.total ?? Number(item.qty || 0) * Number(item.price || 0))
  }));
}

function computeBilling(lineItems, discount, paidAmount, shipping = 0) {
  const subtotal = lineItems.reduce((sum, item) => sum + Number(item.total || 0), 0);
  const amount = Math.max(0, subtotal + Number(shipping || 0) - Number(discount || 0));
  return {
    subtotal,
    amount,
    balanceDue: Math.max(0, amount - Number(paidAmount || 0))
  };
}

function resolveRecognizedIncome(bill) {
  return Number(bill.amount || 0);
}

function findInventoryMatch(db, companyId, description, inventoryId) {
  if (inventoryId) {
    return db.inventory.find(
      (item) => Number(item.companyId) === Number(companyId) && Number(item.id) === Number(inventoryId)
    );
  }

  const target = normalizeText(description);
  return db.inventory.find((item) => {
    if (Number(item.companyId) !== Number(companyId)) return false;
    const name = normalizeText(item.partName);
    return name === target || target.includes(name) || name.includes(target);
  });
}

function revertBillingEffects(db, bill) {
  if (Array.isArray(bill.inventoryAdjustments)) {
    bill.inventoryAdjustments.forEach((adjustment) => {
      const item = db.inventory.find((entry) => entry.id === Number(adjustment.inventoryId));
      if (item) {
        item.stockQty += Number(adjustment.qty || 0);
      }
    });
  }

  if (bill.financeLogId) {
    db.finance = db.finance.filter((entry) => entry.id !== Number(bill.financeLogId));
  }
}

function applyBillingEffects(db, bill) {
  const inventoryAdjustments = [];

  for (const lineItem of bill.lineItems) {
    const inventoryItem = findInventoryMatch(db, bill.companyId, lineItem.description, lineItem.inventoryId);
    if (!inventoryItem) continue;

    const qty = Number(lineItem.qty || 0);
    if (inventoryItem.stockQty < qty) {
      throw new Error(`${inventoryItem.partName} does not have enough stock for this bill.`);
    }

    inventoryItem.stockQty -= qty;
    inventoryAdjustments.push({
      inventoryId: inventoryItem.id,
      partName: inventoryItem.partName,
      unitCost: inventoryItem.unitCost,
      qty
    });
  }

  bill.inventoryAdjustments = inventoryAdjustments;

  const incomeAmount = resolveRecognizedIncome(bill);
  if (incomeAmount > 0) {
    const financeLog = {
      id: nextId(db.finance),
      companyId: bill.companyId,
      companyName: bill.companyName,
      transactionType: "income",
      amount: incomeAmount,
      description: `Billing invoice ${bill.invoiceNumber} - ${bill.customerName} - ${bill.description || bill.billType || "Invoice entry"}`,
      category: "Billing",
      entryDate: bill.invoiceDate || new Date().toISOString().slice(0, 10),
      createdAt: new Date().toISOString(),
      sourceType: "billing",
      sourceId: bill.id
    };
    db.finance.unshift(financeLog);
    bill.financeLogId = financeLog.id;
  } else {
    bill.financeLogId = null;
  }
}

billingRouter.get("/", requirePermission("billing", "view"), (req, res) => {
  const db = readDb();
  const active = db.billing.filter((entry) => !entry.isDeleted);
  res.json(scopeRecords(active, getRequestedCompanyId(req)));
});

billingRouter.post("/", requirePermission("billing", "create"), (req, res) => {
  const db = readDb();
  const company = resolveCompany(db, req.body.companyId);
  if (!company) {
    return res.status(400).json({ message: "Select a valid company before creating billing entries." });
  }

  const bill = {
    id: nextId(db.billing),
    companyId: company.id,
    companyName: company.name,
    billType: req.body.billType || "Invoice",
    invoiceNumber: getNextInvoiceNumber(db),
    customerName: req.body.customerName,
    customerAddress: req.body.customerAddress || "",
    customerPhone: req.body.customerPhone || "",
    description: req.body.description || "",
    lineItems: normalizeLineItems(req.body.lineItems || []),
    paymentMethod: req.body.paymentMethod || "Bank / UPI",
    discount: Number(req.body.discount || 0),
    shipping: Number(req.body.shipping || 0),
    paidAmount: Number(req.body.paidAmount || 0),
    subtotal: 0,
    amount: 0,
    balanceDue: 0,
    status: req.body.status || "Draft",
    invoiceDate: req.body.invoiceDate || new Date().toISOString().slice(0, 10),
    dueDate: req.body.dueDate || ""
  };

  Object.assign(bill, computeBilling(bill.lineItems, bill.discount, bill.paidAmount, bill.shipping));
  if (String(bill.status || "").toLowerCase() !== "draft") {
    applyBillingEffects(db, bill);
  }

  db.billing.unshift(bill);
  writeDb(db);
  res.status(201).json(bill);
});

billingRouter.put("/:id", requirePermission("billing", "edit"), (req, res) => {
  const db = readDb();
  const bill = db.billing.find((entry) => entry.id === Number(req.params.id));
  if (!bill) {
    return res.status(404).json({ message: "Billing entry not found." });
  }

  revertBillingEffects(db, bill);

  Object.assign(bill, {
    billType: req.body.billType ?? bill.billType,
    invoiceNumber: req.body.invoiceNumber ?? bill.invoiceNumber,
    customerName: req.body.customerName ?? bill.customerName,
    customerAddress: req.body.customerAddress ?? bill.customerAddress,
    customerPhone: req.body.customerPhone ?? bill.customerPhone,
    description: req.body.description ?? bill.description,
    lineItems: Array.isArray(req.body.lineItems) ? normalizeLineItems(req.body.lineItems) : bill.lineItems,
    paymentMethod: req.body.paymentMethod ?? bill.paymentMethod,
    discount: req.body.discount !== undefined ? Number(req.body.discount) : bill.discount,
    shipping: req.body.shipping !== undefined ? Number(req.body.shipping) : Number(bill.shipping || 0),
    paidAmount: req.body.paidAmount !== undefined ? Number(req.body.paidAmount) : bill.paidAmount,
    status: req.body.status ?? bill.status,
    invoiceDate: req.body.invoiceDate ?? bill.invoiceDate,
    dueDate: req.body.dueDate ?? bill.dueDate
  });

  Object.assign(bill, computeBilling(bill.lineItems, bill.discount, bill.paidAmount, bill.shipping));
  if (String(bill.status || "").toLowerCase() !== "draft") {
    applyBillingEffects(db, bill);
  }

  writeDb(db);
  res.json(bill);
});

billingRouter.delete("/:id", requirePermission("billing", "delete"), (req, res) => {
  const db = readDb();
  const bill = db.billing.find((entry) => entry.id === Number(req.params.id));
  if (!bill) {
    return res.status(404).json({ message: "Billing entry not found." });
  }
  bill.isDeleted = true;
  bill.deletedAt = new Date().toISOString();
  bill.deletedBy = req.body.email || "system";
  
  if (bill.financeLogId) {
    const financeLog = db.finance.find(f => f.id === bill.financeLogId);
    if (financeLog) {
      financeLog.isDeleted = true;
      financeLog.deletedAt = bill.deletedAt;
      financeLog.deletedBy = bill.deletedBy;
    }
  }

  writeDb(db);
  res.status(204).send();
});
