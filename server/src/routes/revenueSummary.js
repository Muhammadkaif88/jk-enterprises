import { Router } from "express";
import { requirePermission } from "../middleware/rbac.js";
import { readDb } from "../data/store.js";

export const revenueSummaryRouter = Router();

function sumBy(items, type) {
  return items
    .filter((e) => e.transactionType === type)
    .reduce((s, e) => s + Number(e.amount || 0), 0);
}

// GET /api/revenue-summary
// Returns per-company monthly income/expense/profit for last 12 months
revenueSummaryRouter.get("/", requirePermission("revenue", "view"), (req, res) => {
  const db = readDb();
  const finance = db.finance.filter((e) => !e.isDeleted);

  // Build last 12 month keys (YYYY-MM)
  const now = new Date();
  const monthKeys = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    monthKeys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }

  const companies = db.companies;

  // Per-company monthly breakdown
  const companyMonthly = companies.map((company) => {
    const compFinance = finance.filter((e) => Number(e.companyId) === company.id);
    const months = monthKeys.map((key) => {
      const rows = compFinance.filter((e) => {
        const d = (e.entryDate || e.createdAt?.slice(0, 10) || "").slice(0, 7);
        return d === key;
      });
      const income = sumBy(rows, "income");
      const expense = sumBy(rows, "expense") + sumBy(rows, "purchase");
      return { month: key, income, expense, profit: income - expense };
    });
    const allTime = {
      income: sumBy(compFinance, "income"),
      expense: sumBy(compFinance, "expense") + sumBy(compFinance, "purchase"),
    };
    allTime.profit = allTime.income - allTime.expense;
    return { id: company.id, name: company.name, months, allTime };
  });

  // Combined monthly (all companies)
  const combinedMonthly = monthKeys.map((key) => {
    const rows = finance.filter((e) => {
      const d = (e.entryDate || e.createdAt?.slice(0, 10) || "").slice(0, 7);
      return d === key;
    });
    const income = sumBy(rows, "income");
    const expense = sumBy(rows, "expense") + sumBy(rows, "purchase");
    return { month: key, income, expense, profit: income - expense };
  });

  res.json({ monthKeys, companyMonthly, combinedMonthly });
});
