import { Router } from "express";
import { nextId, readDb, writeDb } from "../data/store.js";
import { authorize, isAccountDisabled } from "../middleware/rbac.js";
import { hashPassword, verifyPassword, needsRehash, MIN_PASSWORD_LENGTH } from "../security/passwords.js";
import { signSession } from "../security/session.js";
import { clientIp, createLimiter } from "../security/rateLimit.js";
import { getEffectivePermissions } from "../security/permissions.js";
import { getRequestedCompanyId } from "../services/companyScope.js";

export const authRouter = Router();

// Never send password data (hashed or not) or internal session fields to the browser.
export function sanitizeUser(user) {
  const { password: _password, sessionsValidAfter: _sessionsValidAfter, ...safe } = user;
  return safe;
}

const loginLimiter = createLimiter({ windowMs: 15 * 60 * 1000, max: 8 });
const ipLimiter = createLimiter({ windowMs: 15 * 60 * 1000, max: 40 });
const registerLimiter = createLimiter({ windowMs: 60 * 60 * 1000, max: Number(process.env.REGISTER_RATE_LIMIT) || 10 });

// Used so a login for an unknown email takes about as long as one for a known email.
const DUMMY_HASH = hashPassword("not-a-real-password");

function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function resolveApprovalProfile(profile) {
  const selectedProfile = String(profile || "").trim();
  if (!selectedProfile) {
    return null;
  }

  if (selectedProfile === "manager") {
    return { role: "manager", staffCategory: "Manager" };
  }

  if (selectedProfile === "Investor") {
    return { role: "investor", staffCategory: "Investor" };
  }

  if (selectedProfile === "Freelancer") {
    return { role: "technician", staffCategory: "Freelancer" };
  }

  return {
    role: "technician",
    staffCategory: selectedProfile
  };
}

authRouter.post("/register", (req, res) => {
  const ip = clientIp(req);
  if (registerLimiter.isBlocked(`r:${ip}`)) {
    return res.status(429).json({ message: "Too many sign-up attempts. Please try again later." });
  }
  registerLimiter.recordFailure(`r:${ip}`);

  const db = readDb();
  if (!db.users) db.users = [];
  const email = normalizeEmail(req.body?.email);
  const password = String(req.body?.password ?? "");
  const fullName = String(req.body?.fullName || "").trim();
  const phone = String(req.body?.phone || "").trim();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ message: "Enter a valid email address." });
  }
  if (!fullName) {
    return res.status(400).json({ message: "Full name is required." });
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({ message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
  }
  if (db.users.some((u) => normalizeEmail(u.email) === email)) {
    return res.status(400).json({ message: "User already exists." });
  }

  const user = {
    id: nextId(db.users),
    email,
    password: hashPassword(password),
    fullName,
    phone,
    role: "",
    staffCategory: "",
    companyId: null,
    companyName: "",
    approvalStatus: "pending",
    approvedAt: null,
    approvedBy: null,
    rejectedAt: null,
    rejectedBy: null,
    createdAt: new Date().toISOString()
  };

  db.users.push(user);
  writeDb(db);

  res.status(201).json(sanitizeUser(user));
});

authRouter.post("/login", (req, res) => {
  const db = readDb();
  if (!db.users) db.users = [];
  const email = normalizeEmail(req.body?.email);
  const password = String(req.body?.password ?? "");
  const ip = clientIp(req);

  if (loginLimiter.isBlocked(`e:${email}`) || ipLimiter.isBlocked(`i:${ip}`)) {
    return res.status(429).json({ message: "Too many failed attempts. Please wait a few minutes and try again." });
  }

  const user = db.users.find((u) => normalizeEmail(u.email) === email);
  const passwordOk = user ? verifyPassword(password, user.password) : verifyPassword(password, DUMMY_HASH) && false;

  if (!user || !passwordOk) {
    loginLimiter.recordFailure(`e:${email}`);
    ipLimiter.recordFailure(`i:${ip}`);
    return res.status(401).json({ message: "Invalid credentials." });
  }

  if (user.approvalStatus !== "approved") {
    return res.status(403).json({ message: "Your account is waiting for admin approval. You cannot log in yet." });
  }

  if (isAccountDisabled(db, user)) {
    return res.status(403).json({ message: "Your account has been removed or disabled. Please contact an admin." });
  }

  loginLimiter.clear(`e:${email}`);

  // Upgrade legacy plain-text passwords to a salted hash on first successful login.
  if (needsRehash(user.password)) {
    user.password = hashPassword(password);
    writeDb(db);
  }

  res.json({
    token: signSession(user),
    user: sanitizeUser(user),
    rbac: getEffectivePermissions(db, user, user.companyId)
  });
});

authRouter.get("/me", authorize("investor"), (req, res) => {
  const db = readDb();
  const requestedCompanyId = getRequestedCompanyId(req);
  const companyId = requestedCompanyId ?? req.user.companyId ?? null;
  res.json({
    user: sanitizeUser(req.user),
    rbac: getEffectivePermissions(db, req.user, companyId)
  });
});

authRouter.get("/pending", authorize("admin"), (req, res) => {
  const db = readDb();
  res.json(db.users.filter((user) => user.approvalStatus === "pending").map(sanitizeUser));
});

authRouter.post("/pending/:id/approve", authorize("admin"), (req, res) => {
  const db = readDb();
  const user = db.users.find((entry) => entry.id === Number(req.params.id));
  if (!user) {
    return res.status(404).json({ message: "User not found." });
  }

  const company = db.companies.find((entry) => entry.id === Number(req.body.companyId));
  if (!company) {
    return res.status(400).json({ message: "Select a valid company before approving this account." });
  }

  const accessProfile = resolveApprovalProfile(req.body.accessProfile);
  if (!accessProfile) {
    return res.status(400).json({ message: "Select an employee category before approving this account." });
  }

  user.approvalStatus = "approved";
  user.approvedAt = new Date().toISOString();
  user.approvedBy = req.user?.fullName || "Admin";
  user.rejectedAt = null;
  user.rejectedBy = null;
  user.companyId = company.id;
  user.companyName = company.name;
  user.role = accessProfile.role;
  user.staffCategory = accessProfile.staffCategory;
  user.phone = req.body.phone || user.phone || "";

  const existingStaffProfile = db.staff.find((entry) => entry.email === user.email);
  if (existingStaffProfile) {
    Object.assign(existingStaffProfile, {
      companyId: company.id,
      companyName: company.name,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone || existingStaffProfile.phone || "",
      role: user.role,
      staffCategory: user.staffCategory
    });
  } else {
    db.staff.unshift({
      id: nextId(db.staff),
      companyId: company.id,
      companyName: company.name,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone || "",
      role: user.role,
      staffCategory: user.staffCategory,
      expertise: "",
      attendanceStatus: "Pending Assignment",
      assignedTask: "",
      salary: 0
    });
  }

  writeDb(db);
  res.json(sanitizeUser(user));
});

authRouter.post("/pending/:id/reject", authorize("admin"), (req, res) => {
  const db = readDb();
  const user = db.users.find((entry) => entry.id === Number(req.params.id));
  if (!user) {
    return res.status(404).json({ message: "User not found." });
  }

  user.approvalStatus = "rejected";
  user.rejectedAt = new Date().toISOString();
  user.rejectedBy = req.user?.fullName || "Admin";
  user.approvedAt = null;
  user.approvedBy = null;

  writeDb(db);
  res.json(sanitizeUser(user));
});

// Set user role to admin (admin only)
authRouter.post("/users/:id/set-admin", authorize("admin"), (req, res) => {
  const db = readDb();
  const user = db.users.find((entry) => entry.id === Number(req.params.id));
  if (!user) {
    return res.status(404).json({ message: "User not found." });
  }

  user.role = "admin";
  writeDb(db);
  
  res.json({
    message: "User promoted to admin role",
    user: sanitizeUser(user)
  });
});

// Remove admin role (admin only)
authRouter.post("/users/:id/remove-admin", authorize("admin"), (req, res) => {
  const db = readDb();
  const user = db.users.find((entry) => entry.id === Number(req.params.id));
  if (!user) {
    return res.status(404).json({ message: "User not found." });
  }

  user.role = user.staffCategory === "Manager" ? "manager" : "technician";
  writeDb(db);
  
  res.json({
    message: "Admin role removed from user",
    user: sanitizeUser(user)
  });
});
