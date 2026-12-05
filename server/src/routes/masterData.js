import { Router } from "express";
import { authorize } from "../middleware/rbac.js";
import { readDb, writeDb } from "../data/store.js";

const router = Router();

// GET /api/master-data - any signed-in user (dropdown lists are used across the app)
router.get("/", authorize("investor"), (req, res) => {
  try {
    const db = readDb();
    res.json(db.masterData);
  } catch (err) {
    res.status(500).json({ error: "Failed to read master data" });
  }
});

// PUT /api/master-data - admin only. Only list-type keys (arrays) are accepted.
router.put("/", authorize("admin"), (req, res) => {
  try {
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ message: "Invalid master data." });
    }
    const updates = {};
    for (const [key, value] of Object.entries(body)) {
      if (Array.isArray(value)) {
        updates[key] = value;
      }
    }

    const db = readDb();
    const newMasterData = { ...db.masterData, ...updates };
    writeDb({ ...db, masterData: newMasterData });

    res.json({ success: true, masterData: newMasterData });
  } catch (err) {
    res.status(500).json({ error: "Failed to update master data", details: err.message });
  }
});

export default router;
