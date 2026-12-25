import { Router } from "express";
import { requirePermission } from "../middleware/rbac.js";
import { nextId, readDb, writeDb } from "../data/store.js";
import { getRequestedCompanyId, resolveCompany, scopeRecords } from "../services/companyScope.js";
import {
  getGoogleDriveStatus,
  isGoogleDriveConfigured,
  syncProjectToGoogleDrive
} from "../services/googleDrive.js";

export const projectsRouter = Router();

function sanitizeDriveUrl(value) {
  const trimmed = String(value || "").trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return "";
}

projectsRouter.get("/", requirePermission("projects", "view"), (req, res) => {
  const db = readDb();
  const active = db.projects.filter((entry) => !entry.isDeleted);
  res.json(scopeRecords(active, getRequestedCompanyId(req)));
});

projectsRouter.get("/drive-status", requirePermission("projects", "view"), (_req, res) => {
  const status = getGoogleDriveStatus(readDb());
  res.json({
    configured: status.configured,
    mode: status.mode,
    source: status.source
  });
});

projectsRouter.post("/", requirePermission("projects", "create"), async (req, res) => {
  const db = readDb();
  const company = resolveCompany(db, req.body.companyId);
  if (!company) {
    return res.status(400).json({ message: "Select a valid company before creating a project." });
  }
  const bom = Array.isArray(req.body.bom) ? req.body.bom : [];

  for (const bomItem of bom) {
    const inventoryItem = db.inventory.find((item) => item.id === Number(bomItem.inventoryId));
    if (!inventoryItem) {
      return res.status(400).json({ message: `Inventory item ${bomItem.inventoryId} not found.` });
    }
  }

  const project = {
    id: nextId(db.projects),
    companyId: company.id,
    companyName: company.name,
    projectName: req.body.projectName,
    clientName: req.body.clientName || "",
    status: req.body.status || "rd",
    documentationLink: req.body.documentationLink || "",
    firmwareLink: req.body.firmwareLink || "",
    circuitDiagramLink: req.body.circuitDiagramLink || "",
    codeLink: req.body.codeLink || "",
    googleDriveUrl: sanitizeDriveUrl(req.body.googleDriveUrl),
    componentNotes: req.body.componentNotes || "",
    projectDetails: req.body.projectDetails || "",
    projectCode: req.body.projectCode || "",
    usedComponents: Array.isArray(req.body.usedComponents) ? req.body.usedComponents.filter(Boolean) : [],
    notes: req.body.notes || "",
    circuitAttachments: Array.isArray(req.body.circuitAttachments) ? req.body.circuitAttachments : [],
    projectFiles: Array.isArray(req.body.projectFiles) ? req.body.projectFiles : [],
    imageAttachments: Array.isArray(req.body.imageAttachments) ? req.body.imageAttachments : [],
    bom: bom.map((item) => ({
      inventoryId: Number(item.inventoryId),
      quantity: Number(item.quantity)
    })),
    ideaSourceId: req.body.ideaSourceId || null,
    driveFolderId: "",
    driveSyncedAt: "",
    driveSyncError: "",
    createdAt: new Date().toISOString()
  };

  if (isGoogleDriveConfigured(db)) {
    try {
      const synced = await syncProjectToGoogleDrive(project, db);
      if (synced) {
        project.driveFolderId = synced.folderId;
        project.driveSyncedAt = synced.syncedAt;
        project.driveSyncError = "";
        if (!project.googleDriveUrl) {
          project.googleDriveUrl = synced.folderUrl;
        }
      }
    } catch (err) {
      console.error("Google Drive auto-sync failed (project still saved to DB/R2):", err.message);
      project.driveSyncError = err.message || "Google Drive sync failed";
    }
  }

  db.projects.unshift(project);

  if (project.ideaSourceId) {
    const note = db.notes.find((entry) => entry.id === Number(project.ideaSourceId));
    if (note) {
      note.isConverted = true;
    }
  }

  writeDb(db);
  res.status(201).json(project);
});

projectsRouter.put("/:id", requirePermission("projects", "edit"), (req, res) => {
  const db = readDb();
  const project = db.projects.find((entry) => entry.id === Number(req.params.id));
  if (!project) {
    return res.status(404).json({ message: "Project not found." });
  }

  Object.assign(project, {
    projectName: req.body.projectName ?? project.projectName,
    clientName: req.body.clientName ?? project.clientName,
    status: req.body.status ?? project.status,
    documentationLink: req.body.documentationLink ?? project.documentationLink,
    firmwareLink: req.body.firmwareLink ?? project.firmwareLink,
    circuitDiagramLink: req.body.circuitDiagramLink ?? project.circuitDiagramLink,
    codeLink: req.body.codeLink ?? project.codeLink,
    googleDriveUrl: req.body.googleDriveUrl !== undefined ? sanitizeDriveUrl(req.body.googleDriveUrl) : (project.googleDriveUrl || ""),
    componentNotes: req.body.componentNotes ?? project.componentNotes,
    projectDetails: req.body.projectDetails ?? project.projectDetails,
    projectCode: req.body.projectCode ?? project.projectCode,
    usedComponents: Array.isArray(req.body.usedComponents) ? req.body.usedComponents.filter(Boolean) : project.usedComponents,
    notes: req.body.notes ?? project.notes,
    circuitAttachments: Array.isArray(req.body.circuitAttachments) ? req.body.circuitAttachments : project.circuitAttachments,
    projectFiles: Array.isArray(req.body.projectFiles) ? req.body.projectFiles : project.projectFiles,
    imageAttachments: Array.isArray(req.body.imageAttachments) ? req.body.imageAttachments : project.imageAttachments,
    bom: req.body.bom ? req.body.bom.map((item) => ({
      inventoryId: Number(item.inventoryId),
      quantity: Number(item.quantity)
    })) : project.bom,
    ideaSourceId: req.body.ideaSourceId ?? project.ideaSourceId
  });

  writeDb(db);
  res.json(project);
});

projectsRouter.post("/:id/sync-drive", requirePermission("projects", "edit"), async (req, res) => {
  const db = readDb();
  if (!isGoogleDriveConfigured(db)) {
    return res.status(400).json({
      message: "Google Drive auto-save is not connected yet. An admin can connect it in Settings -> Backup & Restore."
    });
  }
  const project = db.projects.find((entry) => entry.id === Number(req.params.id));
  if (!project || project.isDeleted) {
    return res.status(404).json({ message: "Project not found." });
  }
  try {
    const synced = await syncProjectToGoogleDrive(project, db);
    project.driveFolderId = synced.folderId;
    project.driveSyncedAt = synced.syncedAt;
    project.driveSyncError = "";
    if (!project.googleDriveUrl) {
      project.googleDriveUrl = synced.folderUrl;
    }
    writeDb(db);
    return res.json(project);
  } catch (err) {
    project.driveSyncError = err.message || "Google Drive sync failed";
    writeDb(db);
    return res.status(502).json({ message: `Google Drive sync failed: ${err.message}` });
  }
});

projectsRouter.delete("/:id", requirePermission("projects", "delete"), (req, res) => {
  const db = readDb();
  const id = Number(req.params.id);
  const project = db.projects.find((entry) => entry.id === id);
  
  if (!project) {
    return res.status(404).json({ message: "Project not found." });
  }
  
  project.isDeleted = true;
  project.deletedAt = new Date().toISOString();
  project.deletedBy = req.body.email || "system";
  writeDb(db);
  res.status(204).send();
});
