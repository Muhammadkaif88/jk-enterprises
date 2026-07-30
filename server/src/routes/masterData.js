import { Router } from "express";
import { readDb, writeDb } from "../data/store.js";

const router = Router();

// GET /api/master-data
// Returns the entire masterData object
router.get("/", (req, res) => {
  try {
    const db = readDb();
    res.json(db.masterData);
  } catch (err) {
    res.status(500).json({ error: "Failed to read master data" });
  }
});

// PUT /api/master-data
// Updates the masterData object
router.put("/", (req, res) => {
  try {
    const db = readDb();
    // Assuming the body contains the entire new masterData object
    const newMasterData = { ...db.masterData, ...req.body };
    
    // Update the DB
    writeDb({ ...db, masterData: newMasterData });
    
    res.json({ success: true, masterData: newMasterData });
  } catch (err) {
    res.status(500).json({ error: "Failed to update master data", details: err.message });
  }
});

export default router;
