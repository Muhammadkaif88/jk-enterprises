import { Router } from "express";
import { authorize } from "../middleware/rbac.js";
import { readDb, writeDb } from "../data/store.js";

export const companiesRouter = Router();

companiesRouter.get("/", authorize("investor"), (_req, res) => {
  const db = readDb();
  res.json(db.companies);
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
