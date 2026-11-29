import { Router } from "express";
import { authorize } from "../middleware/rbac.js";
import { readDb, writeDb } from "../data/store.js";

export const companiesRouter = Router();

// authorize() trusts the client-sent x-role header, so for destructive company actions
// we ALSO verify the role stored on the user's own DB record.
function requireStoredAdmin(req, res, next) {
  if (req.user?.role !== "admin") {
    return res.status(403).json({ message: "Only an admin can manage companies." });
  }
  next();
}

companiesRouter.get("/", authorize("investor"), (_req, res) => {
  const db = readDb();
  res.json(db.companies);
});


// Collections that hold records tied to a company (companyId)
const COMPANY_DATA_COLLECTIONS = [
  "staff", "inventory", "finance", "billing", "projects", "tasks", "notes",
  "attendanceLogs", "doubtClearance", "complaints", "investments",
  "investorTransactions", "salaries", "printOrders"
];

function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "company";
}

// Count records that would be orphaned if the company were deleted.
// Soft-deleted (recycle bin) records are reported separately.
function countCompanyData(db, companyId) {
  const live = {};
  let liveTotal = 0;
  let binTotal = 0;
  for (const name of COMPANY_DATA_COLLECTIONS) {
    const rows = Array.isArray(db[name]) ? db[name] : [];
    const mine = rows.filter((row) => Number(row.companyId) === companyId);
    const active = mine.filter((row) => !row.isDeleted).length;
    binTotal += mine.length - active;
    if (active > 0) {
      live[name] = active;
      liveTotal += active;
    }
  }
  const users = (db.users || []).filter(
    (u) => Number(u.companyId) === companyId || Number(u.secondaryCompanyId) === companyId
  );
  if (users.length) {
    live.users = users.length;
    liveTotal += users.length;
  }
  return { live, liveTotal, binTotal };
}

// GET /api/companies/:id/usage - how much data a company holds (admin)
companiesRouter.get("/:id/usage", authorize("admin"), requireStoredAdmin, (req, res) => {
  const db = readDb();
  const id = Number(req.params.id);
  if (!db.companies.some((c) => c.id === id)) {
    return res.status(404).json({ message: "Company not found." });
  }
  res.json(countCompanyData(db, id));
});

// POST /api/companies - create a company (admin only)
companiesRouter.post("/", authorize("admin"), requireStoredAdmin, (req, res) => {
  const db = readDb();
  const name = String(req.body.name || "").trim();
  if (!name) {
    return res.status(400).json({ message: "Company name is required." });
  }
  if (db.companies.some((c) => String(c.name).toLowerCase() === name.toLowerCase())) {
    return res.status(409).json({ message: `A company named "${name}" already exists.` });
  }

  let code = slugify(req.body.code || name);
  const baseCode = code;
  let n = 2;
  while (db.companies.some((c) => c.code === code)) {
    code = `${baseCode}-${n++}`;
  }

  // Never reuse an id, even after deletions
  const id = Math.max(Number(db.lastCompanyId) || 0, ...db.companies.map((c) => Number(c.id) || 0)) + 1;
  db.lastCompanyId = id;

  const text = (key) => String(req.body[key] ?? "").trim();
  const company = {
    id,
    name,
    code,
    logo: "",
    businessType: text("businessType"),
    description: text("description"),
    address: text("address"),
    city: text("city"),
    state: text("state"),
    country: text("country") || "India",
    pinCode: text("pinCode"),
    phone: text("phone"),
    email: text("email"),
    website: text("website"),
    bankName: text("bankName"),
    accountHolder: text("accountHolder"),
    accountNumber: text("accountNumber"),
    ifsc: text("ifsc"),
    branch: text("branch"),
    upiId: text("upiId"),
    gstNumber: text("gstNumber"),
    panNumber: text("panNumber"),
    registrationNumber: text("registrationNumber"),
    totalValuation: Number(req.body.totalValuation) || 0,
    isActive: true,
    createdAt: new Date().toISOString()
  };

  db.companies.push(company);
  writeDb(db);
  res.status(201).json(company);
});

// POST /api/companies/:id/archive and /restore (admin only)
function setActive(active) {
  return (req, res) => {
    const db = readDb();
    const company = db.companies.find((c) => c.id === Number(req.params.id));
    if (!company) return res.status(404).json({ message: "Company not found." });
    if (!active) {
      const activeCount = db.companies.filter((c) => c.isActive !== false).length;
      if (company.isActive !== false && activeCount <= 1) {
        return res.status(400).json({ message: "You can't archive the last active company." });
      }
    }
    company.isActive = active;
    company.archivedAt = active ? null : new Date().toISOString();
    writeDb(db);
    res.json(company);
  };
}
companiesRouter.post("/:id/archive", authorize("admin"), requireStoredAdmin, setActive(false));
companiesRouter.post("/:id/restore", authorize("admin"), requireStoredAdmin, setActive(true));

// DELETE /api/companies/:id - permanent delete (admin only, empty companies only)
companiesRouter.delete("/:id", authorize("admin"), requireStoredAdmin, (req, res) => {
  const db = readDb();
  const id = Number(req.params.id);
  const company = db.companies.find((c) => c.id === id);
  if (!company) return res.status(404).json({ message: "Company not found." });

  if (db.companies.length <= 1) {
    return res.status(400).json({ message: "You can't delete the last company." });
  }

  const usage = countCompanyData(db, id);
  if (usage.liveTotal > 0) {
    const summary = Object.entries(usage.live).map(([k, v]) => `${v} ${k}`).join(", ");
    return res.status(409).json({
      message: `Can't delete "${company.name}" — it still has data (${summary}). Archive it instead, or move/remove that data first.`,
      usage
    });
  }

  // Company is empty: purge its leftover recycle-bin records, then remove it
  for (const name of COMPANY_DATA_COLLECTIONS) {
    if (Array.isArray(db[name])) {
      db[name] = db[name].filter((row) => Number(row.companyId) !== id);
    }
  }
  db.companies = db.companies.filter((c) => c.id !== id);
  writeDb(db);
  res.status(204).send();
});

companiesRouter.put("/:id", authorize("manager"), (req, res) => {
  const db = readDb();
  const company = db.companies.find((entry) => entry.id === Number(req.params.id));
  if (!company) {
    return res.status(404).json({ message: "Company not found." });
  }

  Object.assign(company, {
    name: req.body.name ?? company.name,
    logo: req.body.logo !== undefined ? req.body.logo : company.logo,
    code: req.body.code ?? company.code,
    businessType: req.body.businessType ?? company.businessType,
    description: req.body.description ?? company.description,
    address: req.body.address ?? company.address,
    city: req.body.city ?? company.city,
    state: req.body.state ?? company.state,
    country: req.body.country ?? company.country,
    pinCode: req.body.pinCode ?? company.pinCode,
    phone: req.body.phone ?? company.phone,
    email: req.body.email ?? company.email,
    website: req.body.website ?? company.website,
    bankName: req.body.bankName ?? company.bankName,
    accountHolder: req.body.accountHolder ?? company.accountHolder,
    accountNumber: req.body.accountNumber ?? company.accountNumber,
    ifsc: req.body.ifsc ?? company.ifsc,
    branch: req.body.branch ?? company.branch,
    upiId: req.body.upiId ?? company.upiId,
    gstNumber: req.body.gstNumber ?? company.gstNumber,
    panNumber: req.body.panNumber ?? company.panNumber,
    registrationNumber: req.body.registrationNumber ?? company.registrationNumber,
    totalValuation: req.body.totalValuation !== undefined ? Number(req.body.totalValuation) : company.totalValuation
  });

  db.staff = db.staff.map((entry) =>
    Number(entry.companyId) === company.id ? { ...entry, companyName: company.name } : entry
  );
  db.inventory = db.inventory.map((entry) =>
    Number(entry.companyId) === company.id ? { ...entry, companyName: company.name } : entry
  );
  db.finance = db.finance.map((entry) =>
    Number(entry.companyId) === company.id ? { ...entry, companyName: company.name } : entry
  );
  db.projects = db.projects.map((entry) =>
    Number(entry.companyId) === company.id ? { ...entry, companyName: company.name } : entry
  );
  db.notes = db.notes.map((entry) =>
    Number(entry.companyId) === company.id ? { ...entry, companyName: company.name } : entry
  );
  db.attendanceLogs = db.attendanceLogs.map((entry) =>
    Number(entry.companyId) === company.id ? { ...entry, companyName: company.name } : entry
  );
  db.doubtClearance = db.doubtClearance.map((entry) =>
    Number(entry.companyId) === company.id ? { ...entry, companyName: company.name } : entry
  );
  db.complaints = db.complaints.map((entry) =>
    Number(entry.companyId) === company.id ? { ...entry, companyName: company.name } : entry
  );
  db.tasks = db.tasks.map((entry) =>
    Number(entry.companyId) === company.id ? { ...entry, companyName: company.name } : entry
  );
  db.billing = db.billing.map((entry) =>
    Number(entry.companyId) === company.id ? { ...entry, companyName: company.name } : entry
  );

  writeDb(db);
  res.json(company);
});
