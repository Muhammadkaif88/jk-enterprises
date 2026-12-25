import "dotenv/config";
import { createClient } from "../server/node_modules/@supabase/supabase-js/dist/index.mjs";

const dryRun = process.argv.includes("--dry-run");
const supabaseUrl = String(process.env.SUPABASE_URL || "").trim();
const supabaseKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

if (!supabaseUrl || !supabaseKey) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } });

async function upsertBatch(table, rows, conflictTarget) {
  if (!rows.length) return { table, expected: 0, actual: 0 };
  if (dryRun) {
    return { table, expected: rows.length, actual: rows.length, dryRun: true };
  }
  const { error } = await supabase.from(table).upsert(rows, { onConflict: conflictTarget });
  if (error) {
    throw new Error(`Failed migrating "${table}": ${error.message}`);
  }
  const { count, error: countErr } = await supabase
    .from(table)
    .select("*", { count: "exact", head: true });
  if (countErr) {
    throw new Error(`Failed verifying row count for "${table}": ${countErr.message}`);
  }
  return { table, expected: rows.length, actual: count ?? 0 };
}

async function run() {
  console.log(`Company Loans & Repayments Migration (${dryRun ? "DRY RUN" : "LIVE WRITE"})`);

  const { data: row, error } = await supabase
    .from("erms_db")
    .select("data")
    .eq("id", 1)
    .single();

  if (error || !row?.data) {
    console.error("Could not read erms_db (id=1):", error?.message || "No row found");
    process.exit(1);
  }

  const db = row.data;
  const companies = db.companies || [];
  const validCompanyIds = new Set(companies.map((c) => Number(c.id)));
  const fallbackCompanyId = companies[0]?.id ? Number(companies[0].id) : 1;

  const loans = (db.loans || []).map((loan) => ({
    id: Number(loan.id),
    company_id: validCompanyIds.has(Number(loan.companyId)) ? Number(loan.companyId) : fallbackCompanyId,
    funding_type: String(loan.fundingType || "Personal Hand Loan (Kadam)"),
    lender_name: String(loan.lenderName || "Unknown Lender"),
    principal_amount: Number(loan.principalAmount || 0),
    interest_rate: Number(loan.interestRate || 0),
    is_interest_free: Boolean(loan.isInterestFree),
    start_date: String(loan.startDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
    due_date: loan.dueDate ? String(loan.dueDate).slice(0, 10) : null,
    repayment_mode: String(loan.repaymentMode || "Flexible"),
    emi_amount: Number(loan.emiAmount || 0),
    emi_day: loan.emiDay ? Number(loan.emiDay) : null,
    alert_enabled: loan.alertEnabled !== false,
    alert_days_before: loan.alertDaysBefore !== null && loan.alertDaysBefore !== undefined ? Number(loan.alertDaysBefore) : null,
    payment_account: String(loan.paymentAccount || "Bank"),
    principal_repaid: Number(loan.principalRepaid || 0),
    interest_paid: Number(loan.interestPaid || 0),
    status: String(loan.status || "Active"),
    notes: String(loan.notes || ""),
    finance_disbursement_log_id: loan.financeDisbursementLogId ? Number(loan.financeDisbursementLogId) : null,
    is_deleted: Boolean(loan.isDeleted),
    deleted_at: loan.deletedAt || null,
    deleted_by: loan.deletedBy || null,
    created_at: loan.createdAt || new Date().toISOString(),
    updated_at: loan.updatedAt || new Date().toISOString()
  }));

  const validLoanIds = new Set(loans.map((l) => l.id));
  const repayments = (db.loanRepayments || [])
    .filter((r) => validLoanIds.has(Number(r.loanId)))
    .map((r) => ({
      id: Number(r.id),
      loan_id: Number(r.loanId),
      company_id: validCompanyIds.has(Number(r.companyId)) ? Number(r.companyId) : fallbackCompanyId,
      principal_paid: Number(r.principalPaid || 0),
      interest_paid: Number(r.interestPaid || 0),
      total_paid: Number(r.totalPaid || 0),
      payment_method: String(r.paymentMethod || "Bank"),
      reference_no: String(r.referenceNo || ""),
      payment_date: String(r.paymentDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
      notes: String(r.notes || ""),
      finance_principal_log_id: r.financePrincipalLogId ? Number(r.financePrincipalLogId) : null,
      finance_interest_log_id: r.financeInterestLogId ? Number(r.financeInterestLogId) : null,
      created_at: r.createdAt || new Date().toISOString()
    }));

  const results = [];
  results.push(await upsertBatch("company_loans", loans, "id"));
  results.push(await upsertBatch("loan_repayments", repayments, "id"));

  console.table(results);
  console.log(dryRun ? "Dry run complete." : "Loans migration verified successfully.");
}

run().catch((err) => {
  console.error("Loans migration failed:", err);
  process.exit(1);
});
