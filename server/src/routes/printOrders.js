import { Router } from "express";
import { requirePermission } from "../middleware/rbac.js";
import { nextId, readDb, writeDb } from "../data/store.js";
import { resolveCompany, scopeRecords, getRequestedCompanyId } from "../services/companyScope.js";

export const printOrdersRouter = Router();

const STATUS_OPTIONS = ["Received", "Printing", "Post-processing", "Ready", "Delivered", "Cancelled"];

printOrdersRouter.get("/", requirePermission("printOrders", "view"), (req, res) => {
  const db = readDb();
  if (!db.printOrders) db.printOrders = [];
  const active = db.printOrders.filter((o) => !o.isDeleted);
  res.json(scopeRecords(active, getRequestedCompanyId(req)));
});

printOrdersRouter.post("/", requirePermission("printOrders", "create"), (req, res) => {
  const db = readDb();
  if (!db.printOrders) db.printOrders = [];
  const company = resolveCompany(db, req.body.companyId);
  if (!company) return res.status(400).json({ message: "Select a valid company." });

  const order = {
    id: nextId(db.printOrders),
    companyId: company.id,
    companyName: company.name,
    clientName: req.body.clientName || "",
    clientPhone: req.body.clientPhone || "",
    description: req.body.description || "",
    material: req.body.material || "",
    color: req.body.color || "",
    quantity: Number(req.body.quantity || 1),
    amount: Number(req.body.amount || 0),
    advancePaid: Number(req.body.advancePaid || 0),
    status: req.body.status || "Received",
    dueDate: req.body.dueDate || "",
    notes: req.body.notes || "",
    createdAt: new Date().toISOString(),
    isDeleted: false
  };

  db.printOrders.unshift(order);
  writeDb(db);
  res.status(201).json(order);
});

printOrdersRouter.put("/:id", requirePermission("printOrders", "edit"), (req, res) => {
  const db = readDb();
  if (!db.printOrders) return res.status(404).json({ message: "Not found." });
  const order = db.printOrders.find((o) => o.id === Number(req.params.id));
  if (!order) return res.status(404).json({ message: "Order not found." });
  Object.assign(order, {
    clientName: req.body.clientName ?? order.clientName,
    clientPhone: req.body.clientPhone ?? order.clientPhone,
    description: req.body.description ?? order.description,
    material: req.body.material ?? order.material,
    color: req.body.color ?? order.color,
    quantity: req.body.quantity !== undefined ? Number(req.body.quantity) : order.quantity,
    amount: req.body.amount !== undefined ? Number(req.body.amount) : order.amount,
    advancePaid: req.body.advancePaid !== undefined ? Number(req.body.advancePaid) : order.advancePaid,
    status: req.body.status ?? order.status,
    dueDate: req.body.dueDate ?? order.dueDate,
    notes: req.body.notes ?? order.notes
  });
  writeDb(db);
  res.json(order);
});

printOrdersRouter.delete("/:id", requirePermission("printOrders", "delete"), (req, res) => {
  const db = readDb();
  if (!db.printOrders) return res.status(404).json({ message: "Not found." });
  const order = db.printOrders.find((o) => o.id === Number(req.params.id));
  if (!order) return res.status(404).json({ message: "Not found." });
  order.isDeleted = true;
  order.deletedAt = new Date().toISOString();
  writeDb(db);
  res.status(204).send();
});

// GET /api/print-orders/alerts — overdue + pending balance
printOrdersRouter.get("/alerts", requirePermission("printOrders", "view"), (req, res) => {
  const db = readDb();
  if (!db.printOrders) return res.json([]);
  const today = new Date().toISOString().slice(0, 10);
  const active = db.printOrders.filter((o) => !o.isDeleted && o.status !== "Delivered" && o.status !== "Cancelled");
  const alerts = [];

  for (const order of active) {
    if (order.dueDate && order.dueDate < today) {
      alerts.push({ type: "overdue", orderId: order.id, clientName: order.clientName, message: `Order #${order.id} for ${order.clientName} is overdue (due ${order.dueDate})` });
    }
    const balance = order.amount - order.advancePaid;
    if (balance > 0 && order.status === "Ready") {
      alerts.push({ type: "payment", orderId: order.id, clientName: order.clientName, message: `Order #${order.id} ready — ₹${balance} balance pending from ${order.clientName}` });
    }
  }
  res.json(alerts);
});
