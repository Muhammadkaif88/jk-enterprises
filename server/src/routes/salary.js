import express from 'express';
import { readDb, writeDb, nextId } from '../data/store.js';
import { requireAuthenticated, requirePermission } from '../middleware/rbac.js';
import { can } from '../security/permissions.js';

const router = express.Router();

// Helper to map attendance status to work units
const statusToUnits = (status) => {
  switch (status) {
    case 'Present': return 1.0;
    case 'Three Quarters': return 0.75;
    case 'Late': return 0.75; // Mapping Late to 0.75 as per user's 3/4 day concept
    case 'Half Day': return 0.5;
    case 'Absent': return 0;
    default: return 1.0; // Default to full day if Present but not specifically mapped
  }
};

// GET /api/salaries - Get all salaries for a month/year
router.get('/', requireAuthenticated, (req, res) => {
  const { month, year } = req.query;
  const db = readDb();

  const salaryView = can(db, req.user, 'salary', 'view', { companyId: req.user?.companyId });
  if (salaryView.reason === 'user_deny_override' || (req.user?.hasExplicitRoles === true && !salaryView.allowed)) {
    return res.status(403).json({ message: 'Access denied: you do not have permission to view salary.' });
  }

  let filtered = db.salaries || [];
  if (month) filtered = filtered.filter(s => s.month === Number(month));
  if (year) filtered = filtered.filter(s => s.year === Number(year));

  if (req.user?.role === 'admin' || req.user?.isSuperAdmin || salaryView.scope === 'all') {
    return res.json(filtered);
  }
  if (salaryView.allowed && salaryView.scope === 'company') {
    return res.json(filtered.filter(s => Number(s.companyId) === Number(req.user.companyId)));
  }

  // Ordinary staff without company-wide salary permission only see their own salary
  const staffMember = db.staff.find(s => String(s.email).toLowerCase() === String(req.user.email).toLowerCase());
  if (staffMember) {
    filtered = filtered.filter(s => s.staffId === staffMember.id);
  } else {
    filtered = [];
  }
  res.json(filtered);
});

// POST /api/salaries/calculate - Generate/Sync salaries for a month
router.post('/calculate', requirePermission('salary', 'create'), (req, res) => {
  const { month, year, companyId } = req.body;
  if (!month || !year) return res.status(400).json({ message: "Month and year required" });

  const db = readDb();
  const staffToProcess = db.staff.filter(s => !companyId || s.companyId === Number(companyId));
  const logs = db.attendanceLogs.filter(l => {
    const logDate = new Date(l.date);
    return (logDate.getMonth() + 1) === Number(month) && logDate.getFullYear() === Number(year);
  });

  const updatedSalaries = [...db.salaries];
  
  staffToProcess.forEach(staff => {
    const staffLogs = logs.filter(l => l.staffId === staff.id);
    const workUnits = staffLogs.reduce((sum, log) => sum + statusToUnits(log.status), 0);
    
    // Check if record exists
    const existingIndex = updatedSalaries.findIndex(s => 
      s.staffId === staff.id && s.month === Number(month) && s.year === Number(year)
    );

    const salaryData = {
      staffId: staff.id,
      staffName: staff.fullName,
      companyId: staff.companyId,
      companyName: staff.companyName,
      month: Number(month),
      year: Number(year),
      workUnits,
      dailyWage: staff.dailyWage || 0,
      baseAmount: workUnits * (staff.dailyWage || 0),
      status: 'pending'
    };

    if (existingIndex > -1) {
      // Only update if not paid
      if (updatedSalaries[existingIndex].status !== 'paid') {
        updatedSalaries[existingIndex] = { ...updatedSalaries[existingIndex], ...salaryData };
      }
    } else {
      updatedSalaries.push({
        id: nextId(updatedSalaries),
        ...salaryData,
        bonus: 0,
        deduction: 0,
        finalAmount: salaryData.baseAmount
      });
    }
  });

  db.salaries = updatedSalaries;
  writeDb(db);
  res.json({ message: "Salaries calculated successfully", count: staffToProcess.length });
});

// PATCH /api/salaries/:id - Update salary (manual overrides)
router.patch('/:id', requirePermission('salary', 'edit'), (req, res) => {
  const db = readDb();
  const index = db.salaries.findIndex(s => s.id === Number(req.params.id));
  if (index === -1) return res.status(404).json({ message: "Salary record not found" });

  // Only update if not paid
  if (db.salaries[index].status === 'paid') {
    return res.status(400).json({ message: "Cannot edit paid salary" });
  }

  db.salaries[index] = { ...db.salaries[index], ...req.body };
  
  // Re-calculate final amount if not manually provided
  if (req.body.bonus !== undefined || req.body.deduction !== undefined || req.body.baseAmount !== undefined) {
    const s = db.salaries[index];
    if (req.body.finalAmount === undefined) {
      db.salaries[index].finalAmount = Number(s.baseAmount) + Number(s.bonus || 0) - Number(s.deduction || 0);
    }
  }

  writeDb(db);
  res.json(db.salaries[index]);
});

// POST /api/salaries/:id/approve - Approve salary
router.post('/:id/approve', requirePermission('salary', 'approve'), (req, res) => {
  const db = readDb();
  const index = db.salaries.findIndex(s => s.id === Number(req.params.id));
  if (index === -1) return res.status(404).json({ message: "Salary record not found" });

  db.salaries[index].status = 'approved';
  writeDb(db);
  res.json(db.salaries[index]);
});

// POST /api/salaries/:id/pay - Mark as paid and log finance
// Only admin or Accountant staffCategory can pay
router.post('/:id/pay', requirePermission('salary', 'approve'), (req, res) => {
  const db = readDb();
  const index = db.salaries.findIndex(s => s.id === Number(req.params.id));
  if (index === -1) return res.status(404).json({ message: "Salary record not found" });

  // Restrict: admin, Accountant, or user explicitly granted salary:approve override
  const approveCheck = can(db, req.user, 'salary', 'approve', { companyId: req.user?.companyId });
  if (req.user?.role !== 'admin' && req.user?.staffCategory !== 'Accountant' && approveCheck.reason !== 'user_allow_override') {
    return res.status(403).json({ message: "Only admin or Accountant can process salary payments." });
  }

  const salary = db.salaries[index];
  if (salary.status === 'paid') return res.status(400).json({ message: "Already paid" });

  db.salaries[index].status = 'paid';
  db.salaries[index].paidAt = new Date().toISOString();
  db.salaries[index].paidBy = req.user?.email || 'admin';

  const financeEntry = {
    id: nextId(db.finance),
    companyId: salary.companyId,
    companyName: salary.companyName,
    transactionType: 'expense',
    amount: salary.finalAmount,
    description: `Salary Payment - ${salary.staffName} (${salary.month}/${salary.year})`,
    category: 'Salary',
    entryDate: new Date().toISOString().slice(0, 10),
    createdAt: new Date().toISOString()
  };
  db.finance.push(financeEntry);

  writeDb(db);
  res.json({ salary: db.salaries[index], financeEntry });
});

// POST /api/salaries/manual-pay - Manual one-time payment (bonus/advance/extra)
router.post('/manual-pay', requirePermission('salary', 'approve'), (req, res) => {
  const db = readDb();

  const approveCheck = can(db, req.user, 'salary', 'approve', { companyId: req.user?.companyId });
  if (req.user?.role !== 'admin' && req.user?.staffCategory !== 'Accountant' && approveCheck.reason !== 'user_allow_override') {
    return res.status(403).json({ message: "Only admin or Accountant can process payments." });
  }

  const { staffId, companyId, amount, reason, paymentType } = req.body;
  if (!staffId || !amount || !reason) {
    return res.status(400).json({ message: "staffId, amount, and reason are required." });
  }

  const staff = db.staff.find(s => s.id === Number(staffId));
  if (!staff) return res.status(404).json({ message: "Staff not found." });

  const company = db.companies.find(c => c.id === Number(companyId || staff.companyId));

  const payment = {
    id: nextId(db.salaries),
    staffId: staff.id,
    staffName: staff.fullName,
    companyId: company?.id || staff.companyId,
    companyName: company?.name || staff.companyName,
    month: new Date().getMonth() + 1,
    year: new Date().getFullYear(),
    paymentType: paymentType || 'extra',
    reason,
    baseAmount: 0,
    bonus: paymentType === 'bonus' ? Number(amount) : 0,
    deduction: 0,
    finalAmount: Number(amount),
    status: 'paid',
    paidAt: new Date().toISOString(),
    paidBy: req.user?.email || 'admin',
    isManual: true,
    workUnits: 0,
    dailyWage: 0
  };

  db.salaries.push(payment);

  const financeEntry = {
    id: nextId(db.finance),
    companyId: payment.companyId,
    companyName: payment.companyName,
    transactionType: 'expense',
    amount: Number(amount),
    description: `${paymentType === 'bonus' ? 'Bonus' : paymentType === 'advance' ? 'Advance' : 'Extra Payment'} - ${staff.fullName}: ${reason}`,
    category: 'Salary',
    entryDate: new Date().toISOString().slice(0, 10),
    createdAt: new Date().toISOString()
  };
  db.finance.push(financeEntry);

  writeDb(db);
  res.status(201).json({ payment, financeEntry });
});

export const salaryRouter = router;
