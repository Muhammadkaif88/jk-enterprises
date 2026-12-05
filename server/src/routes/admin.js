import { Router } from "express";
import { authorize } from "../middleware/rbac.js";
import { readDb, writeDb } from "../data/store.js";

export const adminRouter = Router();

adminRouter.get("/export", authorize("admin"), (req, res) => {
  try {
    const db = readDb();
    res.setHeader("Content-Disposition", "attachment; filename=jk_compy_backup.json");
    res.setHeader("Content-Type", "application/json");
    res.send(JSON.stringify(db, null, 2));
  } catch (error) {
    res.status(500).json({ message: "Failed to export data: " + error.message });
  }
});

adminRouter.post("/import", authorize("admin"), (req, res) => {
  try {
    const data = req.body;
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return res.status(400).json({ message: "Invalid backup file format." });
    }
    for (const key of ["companies", "users", "staff"]) {
      if (!Array.isArray(data[key])) {
        return res.status(400).json({ message: `Invalid backup file: "${key}" list is missing.` });
      }
    }
    if (data.companies.length === 0) {
      return res.status(400).json({ message: "Invalid backup file: it contains no companies." });
    }
    // A restore must never lock everybody out: require at least one approved admin who can log in.
    const hasUsableAdmin = data.users.some(
      (user) => user?.role === "admin" && user.approvalStatus === "approved" && user.password && !user.disabled
    );
    if (!hasUsableAdmin) {
      return res.status(400).json({ message: "Invalid backup file: it has no approved admin account." });
    }
    writeDb(data);
    res.json({ message: "Data imported successfully." });
  } catch (error) {
    res.status(500).json({ message: "Failed to import data: " + error.message });
  }
});
