export const VALID_FUNDING_TYPES = [
  "Bank Loan",
  "Personal Hand Loan (Kadam)",
  "Credit Line"
];

export const VALID_REPAYMENT_MODES = [
  "Monthly EMI",
  "Lump Sum",
  "Flexible"
];

/**
 * Computes derived balance and status fields for a loan record based on today's date.
 */
export function computeLoanState(loan, todayStr = new Date().toISOString().slice(0, 10)) {
  const principalAmount = Math.max(0, Number(loan.principalAmount || 0));
  const principalRepaid = Math.max(0, Number(loan.principalRepaid || 0));
  const interestPaid = Math.max(0, Number(loan.interestPaid || 0));
  const principalRemaining = Math.max(0, Number((principalAmount - principalRepaid).toFixed(2)));
  const totalRepaid = Number((principalRepaid + interestPaid).toFixed(2));
  const isInterestFree = Boolean(loan.isInterestFree) || Number(loan.interestRate || 0) === 0;
  const interestRate = isInterestFree ? 0 : Math.max(0, Number(loan.interestRate || 0));
  const dueDate = String(loan.dueDate || "").slice(0, 10);

  let status = "Active";
  if (principalAmount > 0 && principalRemaining <= 0) {
    status = "Closed";
  } else if (principalAmount === 0 && loan.status === "Closed") {
    status = "Closed";
  } else if (dueDate && dueDate < todayStr && principalRemaining > 0) {
    status = "Overdue";
  } else if (principalRepaid > 0) {
    status = "Partially Paid";
  }

  return {
    principalAmount,
    principalRepaid,
    interestPaid,
    principalRemaining,
    totalRepaid,
    isInterestFree,
    interestRate,
    status
  };
}

/**
 * Calculates aggregate KPIs across scoped investors and loans.
 */
export function buildCapitalLoansSummary(investments = [], loans = [], todayStr = new Date().toISOString().slice(0, 10)) {
  const activeInvestments = investments.filter((inv) => !inv.isDeleted);
  const activeLoans = loans
    .filter((loan) => !loan.isDeleted)
    .map((loan) => ({ ...loan, ...computeLoanState(loan, todayStr) }));

  const totalOwnerInvestment = activeInvestments.reduce(
    (sum, inv) => sum + Number(inv.investedFund || 0),
    0
  );
  const totalOwnerReturned = activeInvestments.reduce(
    (sum, inv) => sum + Number(inv.returnedFund || 0),
    0
  );

  let totalLoansPrincipal = 0;
  let totalPrincipalRepaid = 0;
  let totalInterestPaid = 0;
  let totalRepaid = 0;
  let pendingLiability = 0;
  let activeLoanCount = 0;
  let overdueLoanCount = 0;
  let closedLoanCount = 0;
  let monthlyEmiCommitment = 0;

  for (const loan of activeLoans) {
    totalLoansPrincipal += loan.principalAmount;
    totalPrincipalRepaid += loan.principalRepaid;
    totalInterestPaid += loan.interestPaid;
    totalRepaid += loan.totalRepaid;
    pendingLiability += loan.principalRemaining;

    if (loan.status === "Closed") {
      closedLoanCount += 1;
    } else {
      activeLoanCount += 1;
      if (loan.status === "Overdue") {
        overdueLoanCount += 1;
      }
      if (loan.repaymentMode === "Monthly EMI" && Number(loan.emiAmount || 0) > 0) {
        monthlyEmiCommitment += Math.min(Number(loan.emiAmount || 0), loan.principalRemaining);
      }
    }
  }

  return {
    totalOwnerInvestment: Number(totalOwnerInvestment.toFixed(2)),
    totalOwnerReturned: Number(totalOwnerReturned.toFixed(2)),
    totalLoansPrincipal: Number(totalLoansPrincipal.toFixed(2)),
    totalPrincipalRepaid: Number(totalPrincipalRepaid.toFixed(2)),
    totalInterestPaid: Number(totalInterestPaid.toFixed(2)),
    totalRepaid: Number(totalRepaid.toFixed(2)),
    pendingLiability: Number(pendingLiability.toFixed(2)),
    activeLoanCount,
    overdueLoanCount,
    closedLoanCount,
    monthlyEmiCommitment: Number(monthlyEmiCommitment.toFixed(2))
  };
}
