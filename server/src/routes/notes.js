import { Router } from "express";
import { requirePermission } from "../middleware/rbac.js";
import { nextId, readDb, writeDb } from "../data/store.js";
import { getRequestedCompanyId, resolveCompany, scopeRecords } from "../services/companyScope.js";

export const notesRouter = Router();

notesRouter.get("/", requirePermission("notes", "view"), (req, res) => {
  const db = readDb();
  const active = db.notes.filter((entry) => !entry.isDeleted);
  res.json(scopeRecords(active, getRequestedCompanyId(req)));
});

notesRouter.post("/", requirePermission("notes", "create"), (req, res) => {
  const db = readDb();
  const company = resolveCompany(db, req.body.companyId);
  if (!company) {
    return res.status(400).json({ message: "Select a valid company before saving an idea." });
  }
  const note = {
    id: nextId(db.notes),
    companyId: company.id,
    companyName: company.name,
    title: req.body.title,
    details: req.body.details || "",
    ideaFiles: req.body.ideaFiles || [],
    isConverted: false,
    createdAt: new Date().toISOString()
  };
  db.notes.unshift(note);
  writeDb(db);
  res.status(201).json(note);
});

notesRouter.put("/:id", requirePermission("notes", "edit"), (req, res) => {
  const db = readDb();
  const note = db.notes.find((entry) => entry.id === Number(req.params.id));
  if (!note) {
    return res.status(404).json({ message: "Idea note not found." });
  }
  Object.assign(note, {
    title: req.body.title ?? note.title,
    details: req.body.details ?? note.details,
    ideaFiles: req.body.ideaFiles ?? note.ideaFiles,
    isConverted: req.body.isConverted ?? note.isConverted
  });
  writeDb(db);
  res.json(note);
});

notesRouter.delete("/:id", requirePermission("notes", "delete"), (req, res) => {
  const db = readDb();
  const id = Number(req.params.id);
  const note = db.notes.find((entry) => entry.id === id);
  
  if (!note) {
    return res.status(404).json({ message: "Idea note not found." });
  }
  
  note.isDeleted = true;
  note.deletedAt = new Date().toISOString();
  note.deletedBy = req.body.email || "system";
  writeDb(db);
  res.status(204).send();
});
