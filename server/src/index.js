import "dotenv/config";
import express from "express";
import cors from "cors";
import compression from "compression";
import { overviewRouter } from "./routes/overview.js";
import { inventoryRouter } from "./routes/inventory.js";
import { financeRouter } from "./routes/finance.js";
import { projectsRouter } from "./routes/projects.js";
import { notesRouter } from "./routes/notes.js";
import { teamRouter } from "./routes/team.js";
import { authRouter } from "./routes/auth.js";
import { staffTrackingRouter } from "./routes/staffTracking.js";
import { companiesRouter } from "./routes/companies.js";
import { tasksRouter } from "./routes/tasks.js";
import { billingRouter } from "./routes/billing.js";
import { investmentsRouter } from "./routes/investments.js";
import { recycleBinRouter } from "./routes/recycleBin.js";
import { adminRouter } from "./routes/admin.js";
import { salaryRouter } from "./routes/salary.js";
import { revenueSummaryRouter } from "./routes/revenueSummary.js";
import { printOrdersRouter } from "./routes/printOrders.js";
import masterDataRoutes from "./routes/masterData.js";
import { googleDriveIntegrationRouter } from "./routes/googleDriveIntegration.js";
import { readDb, writeDb, initDb, pendingWrites, consumeLegacyPasswordMigration } from "./data/store.js";
import { requireAuthenticated } from "./middleware/rbac.js";

const app = express();
const port = process.env.PORT || 4000;

app.use(compression());
app.use(cors());
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

// Basic hardening headers
app.disable("x-powered-by");
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
});

// Wait for pending database writes before answering (needed on serverless hosting), and report
// a failed save to the caller instead of pretending it worked.
async function flushWrites() {
  if (pendingWrites.length === 0) {
    return null;
  }
  const results = await Promise.allSettled([...pendingWrites]);
  const failed = results.find((result) => result.status === "rejected");
  return failed ? failed.reason : null;
}

app.use((req, res, next) => {
  const originalJson = res.json;
  const originalSend = res.send;
  let flushed = false;

  async function settleWrites() {
    if (flushed) {
      return false;
    }
    flushed = true;
    const failure = await flushWrites();
    if (failure) {
      console.error("Save failed, reporting error to client:", failure);
      res.status(500);
      return true;
    }
    return false;
  }

  res.json = async function (body) {
    const failed = await settleWrites();
    return originalJson.call(
      this,
      failed ? { message: "Your changes could not be saved. Please try again." } : body
    );
  };

  res.send = async function (body) {
    const failed = await settleWrites();
    if (failed) {
      this.type("application/json");
      return originalSend.call(this, JSON.stringify({ message: "Your changes could not be saved. Please try again." }));
    }
    return originalSend.call(this, body);
  };

  next();
});

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

// Database initialization middleware for serverless environment
app.use(async (req, res, next) => {
  try {
    const forceRefresh = req.method !== "GET";
    await initDb(forceRefresh);
    if (consumeLegacyPasswordMigration()) {
      try {
        writeDb(readDb()); // persist the hashed passwords immediately
      } catch (migrationError) {
        console.error("Could not save migrated passwords:", migrationError);
      }
    }
    next();
  } catch (err) {
    if (err?.code === "DB_UNAVAILABLE") {
      // Reads may continue on the last snapshot that really came from the database;
      // anything that writes is refused so stale data is never saved over newer data.
      if (req.method === "GET" && err.stale) {
        res.setHeader("X-Data-Stale", "1");
        return next();
      }
      return res.status(503).json({ message: "The database is temporarily unavailable. Please try again in a moment." });
    }
    console.error("Failed to initialize database:", err);
    next(err);
  }
});

// Everything under /api needs a valid signed session token, except sign-in, sign-up, and OAuth callbacks (verified by HMAC state).
const PUBLIC_API_PATHS = new Set(["/api/auth/login", "/api/auth/register", "/api/integrations/google-drive/callback"]);
app.use("/api", (req, res, next) => {
  if (PUBLIC_API_PATHS.has(req.originalUrl.split("?")[0])) {
    return next();
  }
  return requireAuthenticated(req, res, next);
});

app.use("/api/overview", overviewRouter);
app.use("/api/inventory", inventoryRouter);
app.use("/api/finance", financeRouter);
app.use("/api/projects", projectsRouter);
app.use("/api/notes", notesRouter);
app.use("/api/team", teamRouter);
app.use("/api/auth", authRouter);
app.use("/api/staff-tracking", staffTrackingRouter);
app.use("/api/companies", companiesRouter);
app.use("/api/tasks", tasksRouter);
app.use("/api/billing", billingRouter);
app.use("/api/investments", investmentsRouter);
app.use("/api/recycle-bin", recycleBinRouter);
app.use("/api/admin", adminRouter);
app.use("/api/salaries", salaryRouter);
app.use("/api/revenue-summary", revenueSummaryRouter);
app.use("/api/print-orders", printOrdersRouter);
app.use("/api/master-data", masterDataRoutes);
app.use("/api/integrations/google-drive", googleDriveIntegrationRouter);

// Auto-cleanup function - runs every 24 hours
async function runAutoCleanup() {
  try {
    await initDb(true);
  } catch (err) {
    console.error("[Auto Cleanup] skipped, database not available:", err.message);
    return;
  }
  const COLLECTIONS = ["inventory", "finance", "billing", "projects", "tasks", "investments", "notes", "attendanceLogs", "doubtClearance", "complaints"];
  const TEN_DAYS_MS = 10 * 24 * 60 * 60 * 1000;

  const db = readDb();
  let totalCleaned = 0;

  for (const collection of COLLECTIONS) {
    if (!Array.isArray(db[collection])) continue;

    const initialLength = db[collection].length;
    db[collection] = db[collection].filter((entry) => {
      if (entry.isDeleted === true && entry.deletedAt) {
        const deletedTime = new Date(entry.deletedAt).getTime();
        const now = new Date().getTime();
        if (now - deletedTime > TEN_DAYS_MS) {
          totalCleaned++;
          
          if (collection === "staff") {
            const userIndex = db.users.findIndex(u => String(u.email).toLowerCase() === String(entry.email).toLowerCase());
            if (userIndex !== -1) {
              db.users.splice(userIndex, 1);
            }
          }
          
          return false; // Remove permanently
        }
      }
      return true; // Keep
    });
  }

  if (totalCleaned > 0) {
    writeDb(db);
    console.log(`[Auto Cleanup] Permanently deleted ${totalCleaned} expired items from recycle bin`);
  }
}

// Schedule cleanup every 24 hours
setInterval(() => runAutoCleanup().catch((err) => console.error("[Auto Cleanup] failed:", err)), 24 * 60 * 60 * 1000).unref();

app.use("/api", (_req, res) => {
  res.status(404).json({ message: "Not found." });
});

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err?.type === "entity.too.large") {
    return res.status(413).json({ message: "The uploaded data is too large." });
  }
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ message: "Invalid request body." });
  }
  console.error("Unhandled error:", err);
  res.status(500).json({ message: "Something went wrong on the server." });
});

if (!process.env.VERCEL) {
  // Only listen on TCP port if running locally (not in serverless environment)
  app.listen(port, () => {
    console.log(`ERMS API listening on http://localhost:${port}`);
  });
}

export default app;
