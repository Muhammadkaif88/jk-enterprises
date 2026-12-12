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
  console.log(`Phase A Postgres Migration (${dryRun ? "DRY RUN" : "LIVE WRITE"})`);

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
  const companies = (db.companies || []).map((c) => ({
    id: Number(c.id),
    code: String(c.code || `company-${c.id}`),
    name: String(c.name || `Company ${c.id}`),
    business_type: String(c.businessType || ""),
    description: String(c.description || ""),
    address: String(c.address || ""),
    city: String(c.city || ""),
    state: String(c.state || ""),
    country: String(c.country || "India"),
    pin_code: String(c.pinCode || ""),
    phone: String(c.phone || ""),
    email: String(c.email || ""),
    website: String(c.website || ""),
    logo_url: String(c.logo || c.logoUrl || ""),
    bank_name: String(c.bankName || ""),
    account_holder: String(c.accountHolder || ""),
    account_number: String(c.accountNumber || ""),
    ifsc: String(c.ifsc || ""),
    branch: String(c.branch || ""),
    upi_id: String(c.upiId || ""),
    gst_number: String(c.gstNumber || ""),
    pan_number: String(c.panNumber || ""),
    registration_number: String(c.registrationNumber || ""),
    total_valuation: Number(c.totalValuation || 0),
    is_archived: c.isActive === false
  }));

  const validCompanyIds = new Set(companies.map((c) => c.id));

  const users = (db.users || []).map((u) => ({
    id: Number(u.id),
    email: String(u.email || "").toLowerCase(),
    password_hash: String(u.password || ""),
    full_name: String(u.fullName || u.email || "User"),
    phone: String(u.phone || ""),
    legacy_role: String(u.role || "technician"),
    staff_category: String(u.staffCategory || ""),
    primary_company_id: validCompanyIds.has(Number(u.companyId)) ? Number(u.companyId) : null,
    approval_status: ["pending", "approved", "rejected"].includes(u.approvalStatus) ? u.approvalStatus : "pending",
    is_super_admin: u.role === "admin" || u.isSuperAdmin === true,
    disabled: u.disabled === true,
    can_assign_tasks: u.canAssignTasks === true,
    sessions_valid_after: u.sessionsValidAfter || null
  }));

  const userCompanies = [];
  for (const u of db.users || []) {
    const uid = Number(u.id);
    if (validCompanyIds.has(Number(u.companyId))) {
      userCompanies.push({ user_id: uid, company_id: Number(u.companyId), is_primary: true });
    }
    if (validCompanyIds.has(Number(u.secondaryCompanyId)) && Number(u.secondaryCompanyId) !== Number(u.companyId)) {
      userCompanies.push({ user_id: uid, company_id: Number(u.secondaryCompanyId), is_primary: false });
    }
  }

  const usersByEmail = new Map(users.map((u) => [u.email, u.id]));
  const fallbackCompanyId = companies[0]?.id || 1;
  const staff = (db.staff || []).map((s) => ({
    id: Number(s.id),
    user_id: usersByEmail.get(String(s.email || "").toLowerCase()) || null,
    company_id: validCompanyIds.has(Number(s.companyId)) ? Number(s.companyId) : fallbackCompanyId,
    full_name: String(s.fullName || s.name || "Staff"),
    email: String(s.email || ""),
    phone: String(s.phone || ""),
    role: String(s.role || "technician"),
    staff_category: String(s.staffCategory || ""),
    expertise: String(s.expertise || ""),
    attendance_status: String(s.attendanceStatus || "Present"),
    assigned_task: String(s.assignedTask || ""),
    salary: Number(s.salary || 0),
    deleted_at: s.isDeleted ? (s.deletedAt || new Date().toISOString()) : null
  }));

  const roles = (db.roles || []).map((r) => ({
    id: Number(r.id),
    code: String(r.code),
    name: String(r.name),
    description: String(r.description || ""),
    is_system: Boolean(r.isSystem),
    is_active: r.isActive !== false
  }));

  const rolePermissions = (db.rolePermissions || []).map((rp) => ({
    role_id: Number(rp.roleId),
    module_key: String(rp.moduleKey),
    action: String(rp.action),
    scope: String(rp.scope || "company")
  }));

  const userRoles = (db.userRoles || []).map((ur) => ({
    user_id: Number(ur.userId),
    role_id: Number(ur.roleId)
  }));

  const customers = (db.customers || []).map((c) => ({
    id: Number(c.id),
    company_id: validCompanyIds.has(Number(c.companyId)) ? Number(c.companyId) : fallbackCompanyId,
    customer_code: String(c.customerCode || `CUST-${c.id}`),
    name: String(c.name || "Customer"),
    customer_type: String(c.customerType || "individual"),
    contact_person: String(c.contactPerson || ""),
    phone: String(c.phone || ""),
    email: String(c.email || ""),
    address: String(c.address || ""),
    gst_number: String(c.gstNumber || ""),
    category: String(c.category || ""),
    notes: String(c.notes || ""),
    version: Number(c.version || 1),
    deleted_at: c.isDeleted ? (c.deletedAt || new Date().toISOString()) : null
  }));

  const payments = (db.payments || []).map((p) => ({
    id: Number(p.id),
    company_id: validCompanyIds.has(Number(p.companyId)) ? Number(p.companyId) : fallbackCompanyId,
    customer_id: p.customerId ? Number(p.customerId) : null,
    customer_name: String(p.customerName || ""),
    invoice_ref: String(p.invoiceRef || ""),
    payment_date: String(p.paymentDate || p.createdAt || new Date().toISOString()).slice(0, 10),
    amount: Number(p.amount || 0),
    payment_method: String(p.paymentMethod || "Cash"),
    reference_no: String(p.referenceNo || ""),
    status: ["received", "reversed", "pending"].includes(p.status) ? p.status : "received",
    notes: String(p.notes || "")
  }));

  const stockMovements = (db.stockMovements || []).map((m) => ({
    id: Number(m.id),
    company_id: validCompanyIds.has(Number(m.companyId)) ? Number(m.companyId) : fallbackCompanyId,
    inventory_item_id: String(m.inventoryItemId || ""),
    item_name: String(m.itemName || ""),
    movement_type: String(m.movementType || "adjustment"),
    quantity_delta: Number(m.quantityDelta || 0),
    prev_qty: m.prevQty !== undefined ? Number(m.prevQty) : null,
    new_qty: m.newQty !== undefined ? Number(m.newQty) : null,
    reference_type: String(m.referenceType || ""),
    reference_id: String(m.referenceId || ""),
    reason: String(m.reason || "")
  }));

  const ledgerEntries = (db.accountingLedger || []).map((l) => ({
    id: Number(l.id),
    company_id: validCompanyIds.has(Number(l.companyId)) ? Number(l.companyId) : fallbackCompanyId,
    entry_date: String(l.entryDate || l.createdAt || new Date().toISOString()).slice(0, 10),
    reference: String(l.reference || ""),
    party_name: String(l.partyName || ""),
    description: String(l.description || ""),
    debit: Number(l.debit || 0),
    credit: Number(l.credit || 0),
    payment_method: String(l.paymentMethod || ""),
    source_module: String(l.sourceModule || "billing")
  }));

  const results = [];
  results.push(await upsertBatch("companies", companies, "id"));
  results.push(await upsertBatch("users", users, "id"));
  results.push(await upsertBatch("user_companies", userCompanies, "user_id,company_id"));
  results.push(await upsertBatch("staff", staff, "id"));
  if (roles.length) results.push(await upsertBatch("roles", roles, "id"));
  if (rolePermissions.length) results.push(await upsertBatch("role_permissions", rolePermissions, "role_id,module_key,action"));
  if (userRoles.length) results.push(await upsertBatch("user_roles", userRoles, "user_id,role_id"));
  if (customers.length) results.push(await upsertBatch("customers", customers, "id"));
  if (payments.length) results.push(await upsertBatch("payments", payments, "id"));
  if (stockMovements.length) results.push(await upsertBatch("stock_movements", stockMovements, "id"));
  if (ledgerEntries.length) results.push(await upsertBatch("accounting_ledger_entries", ledgerEntries, "id"));

  console.table(results);
  for (const r of results) {
    if (!r.dryRun && r.actual < r.expected) {
      console.error(`Row count mismatch on ${r.table}: expected >= ${r.expected}, got ${r.actual}`);
      process.exit(1);
    }
  }
  console.log(dryRun ? "Dry run complete." : "Phase A migration verified successfully.");
}

run().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
