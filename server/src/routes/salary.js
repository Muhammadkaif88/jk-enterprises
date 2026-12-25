import express from 'express';
import { readDb, writeDb, nextId } from '../data/store.js';
import { requireAuthenticated, requirePermission } from '../middleware/rbac.js';
import { can, resolveUserActiveRoles } from '../security/permissions.js';
import { getRequestedCompanyId, scopeRecords } from '../services/companyScope.js';
import { classifyDayApproval, computeWorkedMinutes } from '../services/attendanceStatus.js';
import { formatWorkedDuration } from '../services/indiaTime.js';

const router = express.Router();

// Helper to map attendance status to work units
const statusToUnits = (log, workedMinutes = 0) => {
  const status = String(log?.status || '');
  if (status === 'Leave' || status === 'Absent') return 0;
  if (status === 'Half Day') return 0.5;
  if (status === 'Three Quarters' || status === 'Late') return 0.75;
  if (workedMinutes > 0 && !log?.status) {
    const approval = classifyDayApproval(log, workedMinutes);
    if (approval === 'Full Day Approved') return 1.0;
    if (approval === '3/4 Day Approved') return 0.75;
    if (approval === 'Half Day Approved') return 0.5;
  }
  return 1.0;
};

function canProcessSalaryPayment(db, req) {
  const approveCheck = can(db, req.user, 'salary', 'approve', { companyId: req.user?.companyId });
  const activeRoles = resolveUserActiveRoles(db, req.user || {});
  const hasAccountantRole = activeRoles.some((r) => r.code === 'accountant');
  const cat = String(req.user?.staffCategory || '').trim().toLowerCase();
  return (
    req.user?.role === 'admin' ||
    req.user?.isSuperAdmin === true ||
    cat === 'accountant' ||
    cat === 'account staff' ||
    hasAccountantRole ||
    approveCheck.reason === 'user_allow_override'
  );
}

// GET /api/salaries - Get all salaries for a month/year (and company scope)
router.get('/', requireAuthenticated, (req, res) => {
  const { month, year } = req.query;
  const db = readDb();
  const requestedCompanyId = getRequestedCompanyId(req);

  const salaryView = can(db, req.user, 'salary', 'view', { companyId: req.user?.companyId });
  if (salaryView.reason === 'user_deny_override' || (req.user?.hasExplicitRoles === true && !salaryView.allowed)) {
    return res.status(403).json({ message: 'Access denied: you do not have permission to view salary.' });
  }

  let filtered = (db.salaries || []).filter((s) => !s.isDeleted);
  if (month) filtered = filtered.filter((s) => Number(s.month) === Number(month));
  if (year) filtered = filtered.filter((s) => Number(s.year) === Number(year));

  if (req.user?.role === 'admin' || req.user?.isSuperAdmin || salaryView.scope === 'all') {
    return res.json(scopeRecords(filtered, requestedCompanyId));
  }
  if (salaryView.allowed && salaryView.scope === 'company') {
    return res.json(filtered.filter((s) => Number(s.companyId) === Number(req.user.companyId)));
  }

  // Ordinary staff without company-wide salary permission only see their own salary
  const staffMember = (db.staff || []).find(
    (s) => !s.isDeleted && String(s.email || '').toLowerCase() === String(req.user?.email || '').toLowerCase()
  );
  if (staffMember) {
    filtered = filtered.filter((s) => Number(s.staffId) === Number(staffMember.id));
  } else {
    filtered = [];
  }
  res.json(filtered);
});

// POST /api/salaries/calculate - Generate/Sync salaries for a month (by Hours Worked or Attendance Days)
router.post('/calculate', requirePermission('salary', 'create'), (req, res) => {
  const { month, year, companyId, payBasis, standardHoursPerDay } = req.body;
  const parsedMonth = Number(month);
  const parsedYear = Number(year);
  if (!parsedMonth || parsedMonth < 1 || parsedMonth > 12 || !parsedYear || parsedYear < 2000) {
    return res.status(400).json({ message: 'Valid month and year are required.' });
  }

  const db = readDb();
  const normalizedPayBasis = payBasis === 'hours' ? 'hours' : 'days';
  const stdHours = Math.min(24, Math.max(1, Number(standardHoursPerDay || 8)));

  const requestedCompanyId =
    companyId !== undefined && companyId !== null && companyId !== '' ? companyId : getRequestedCompanyId(req);
  const effectiveCompanyFilter =
    req.user?.role === 'admin' || req.user?.isSuperAdmin
      ? requestedCompanyId && requestedCompanyId !== 'all'
        ? Number(requestedCompanyId)
        : null
      : Number(req.user?.companyId || requestedCompanyId);

  if (
    req.user?.role !== 'admin' &&
    req.user?.isSuperAdmin !== true &&
    requestedCompanyId &&
    requestedCompanyId !== 'all' &&
    Number(requestedCompanyId) !== Number(req.user?.companyId)
  ) {
    return res.status(403).json({ message: 'Cannot calculate salaries outside your assigned company.' });
  }

  const staffToProcess = (db.staff || []).filter(
    (s) => !s.isDeleted && (!effectiveCompanyFilter || Number(s.companyId) === Number(effectiveCompanyFilter))
  );

  const monthPrefix = `${parsedYear}-${String(parsedMonth).padStart(2, '0')}-`;
  const logs = (db.attendanceLogs || []).filter(
    (l) => !l.isDeleted && String(l.date || '').startsWith(monthPrefix)
  );

  const updatedSalaries = [...(db.salaries || [])];
  const syncedRows = [];

  staffToProcess.forEach((staff) => {
    const staffLogs = logs.filter((l) => Number(l.staffId) === Number(staff.id));
    let daysPresent = 0;
    let leaveDays = 0;
    let workUnits = 0;
    let totalWorkedMinutes = 0;

    for (const log of staffLogs) {
      if (log.status === 'Leave' || log.status === 'Absent') {
        leaveDays += 1;
        continue;
      }
      daysPresent += 1;
      const mins = computeWorkedMinutes(log);
      totalWorkedMinutes += mins;
      workUnits += statusToUnits(log, mins);
    }

    workUnits = Number(workUnits.toFixed(2));
    const totalWorkedHours = Number((totalWorkedMinutes / 60).toFixed(2));
    const totalWorkedDuration = formatWorkedDuration(totalWorkedMinutes);

    const dailyWage = Number(staff.dailyWage || 0);
    const hourlyRate =
      Number(staff.hourlyRate) > 0
        ? Number(staff.hourlyRate)
        : Number((dailyWage / stdHours).toFixed(2));

    const baseAmount =
      normalizedPayBasis === 'hours'
        ? Math.round(totalWorkedHours * hourlyRate)
        : Math.round(workUnits * dailyWage * 100) / 100;

    const existingIndex = updatedSalaries.findIndex(
      (s) => !s.isManual && Number(s.staffId) === Number(staff.id) && Number(s.month) === parsedMonth && Number(s.year) === parsedYear
    );

    const salaryData = {
      staffId: staff.id,
      staffName: staff.fullName,
      companyId: staff.companyId,
      companyName: staff.companyName,
      month: parsedMonth,
      year: parsedYear,
      payBasis: normalizedPayBasis,
      standardHoursPerDay: stdHours,
      daysPresent,
      leaveDays,
      workUnits,
      totalWorkedMinutes,
      totalWorkedHours,
      totalWorkedDuration,
      dailyWage,
      hourlyRate,
      baseAmount,
      syncedAt: new Date().toISOString()
    };

    if (existingIndex > -1) {
      if (updatedSalaries[existingIndex].status !== 'paid') {
        const bonus = Number(updatedSalaries[existingIndex].bonus || 0);
        const deduction = Number(updatedSalaries[existingIndex].deduction || 0);
        updatedSalaries[existingIndex] = {
          ...updatedSalaries[existingIndex],
          ...salaryData,
          status: updatedSalaries[existingIndex].status || 'pending',
          finalAmount: Math.max(0, Math.round((baseAmount + bonus - deduction) * 100) / 100)
        };
      }
      syncedRows.push(updatedSalaries[existingIndex]);
    } else {
      const created = {
        id: nextId(updatedSalaries),
        ...salaryData,
        status: 'pending',
        bonus: 0,
        deduction: 0,
        finalAmount: baseAmount
      };
      updatedSalaries.push(created);
      syncedRows.push(created);
    }
  });

  db.salaries = updatedSalaries;
  writeDb(db);
  res.json({
    message: `Salaries synced for ${parsedMonth}/${parsedYear} (${normalizedPayBasis === 'hours' ? 'Hours Worked' : 'Days Worked'})`,
    count: staffToProcess.length,
    payBasis: normalizedPayBasis,
    standardHoursPerDay: stdHours,
    salaries: syncedRows
  });
});

// PATCH /api/salaries/:id - Update salary (manual overrides)
router.patch('/:id', requirePermission('salary', 'edit'), (req, res) => {
  const db = readDb();
  const index = (db.salaries || []).findIndex((s) => Number(s.id) === Number(req.params.id));
  if (index === -1) return res.status(404).json({ message: 'Salary record not found' });

  if (db.salaries[index].status === 'paid') {
    return res.status(400).json({ message: 'Cannot edit paid salary' });
  }

  const next = { ...db.salaries[index], ...req.body };
  if (req.body.bonus !== undefined || req.body.deduction !== undefined || req.body.baseAmount !== undefined) {
    if (req.body.finalAmount === undefined) {
      next.finalAmount = Math.max(
        0,
        Math.round((Number(next.baseAmount || 0) + Number(next.bonus || 0) - Number(next.deduction || 0)) * 100) / 100
      );
    }
  }
  db.salaries[index] = next;

  writeDb(db);
  res.json(db.salaries[index]);
});

// POST /api/salaries/:id/approve - Approve salary
router.post('/:id/approve', requirePermission('salary', 'approve'), (req, res) => {
  const db = readDb();
  const index = (db.salaries || []).findIndex((s) => Number(s.id) === Number(req.params.id));
  if (index === -1) return res.status(404).json({ message: 'Salary record not found' });

  if (db.salaries[index].status === 'paid') {
    return res.status(400).json({ message: 'Salary is already paid' });
  }

  db.salaries[index].status = 'approved';
  db.salaries[index].approvedAt = new Date().toISOString();
  db.salaries[index].approvedBy = req.user?.fullName || req.user?.email || 'admin';
  writeDb(db);
  res.json(db.salaries[index]);
});

// POST /api/salaries/:id/pay - Mark as paid and log finance
router.post('/:id/pay', requirePermission('salary', 'approve'), (req, res) => {
  const db = readDb();
  const index = (db.salaries || []).findIndex((s) => Number(s.id) === Number(req.params.id));
  if (index === -1) return res.status(404).json({ message: 'Salary record not found' });

  if (!canProcessSalaryPayment(db, req)) {
    return res.status(403).json({ message: 'Only admin or Accountant can process salary payments.' });
  }

  const salary = db.salaries[index];
  if (salary.status === 'paid') return res.status(400).json({ message: 'Already paid' });

  db.salaries[index].status = 'paid';
  db.salaries[index].paidAt = new Date().toISOString();
  db.salaries[index].paidBy = req.user?.email || 'admin';

  const hoursNote =
    Number(salary.totalWorkedHours || 0) > 0
      ? ` — ${salary.totalWorkedHours} hrs / ${salary.daysPresent ?? salary.workUnits} days`
      : '';

  const financeEntry = {
    id: nextId(db.finance),
    companyId: salary.companyId,
    companyName: salary.companyName,
    transactionType: 'expense',
    amount: Number(salary.finalAmount || 0),
    description: `Salary Payment - ${salary.staffName} (${salary.month}/${salary.year}${hoursNote})`,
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

  if (!canProcessSalaryPayment(db, req)) {
    return res.status(403).json({ message: 'Only admin or Accountant can process payments.' });
  }

  const { staffId, companyId, amount, reason, paymentType } = req.body;
  if (!staffId || !amount || !reason) {
    return res.status(400).json({ message: 'staffId, amount, and reason are required.' });
  }

  const staff = (db.staff || []).find((s) => !s.isDeleted && Number(s.id) === Number(staffId));
  if (!staff) return res.status(404).json({ message: 'Staff not found.' });

  const targetCompanyId = companyId && companyId !== 'all' ? Number(companyId) : Number(staff.companyId);
  const company = (db.companies || []).find((c) => Number(c.id) === targetCompanyId);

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
    daysPresent: 0,
    totalWorkedHours: 0,
    totalWorkedMinutes: 0,
    totalWorkedDuration: '0h 00m',
    workUnits: 0,
    dailyWage: 0,
    hourlyRate: 0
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
export default router;
