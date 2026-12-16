import { backendJson } from "@/lib/api";
import type { Category } from "@/lib/categories";
import { addMonths, median } from "@/lib/month";

interface Row { month: string; category: string; amount: string; n: number }

export interface GroupSpend {
  id: string;
  name: string;
  spent: number; // Rappen, positive = spent
  usual: number; // median of the 6 months before
  budget: number | null;
  subs: { id: string; name: string; spent: number }[];
}

/** Spending per top-level expense category for `month`, with the 6-month median and budgets. */
export async function spendingFor(month: string, cats: Category[]) {
  const from = addMonths(month, -6);
  const [{ rows, merchants }, { budgets }] = await Promise.all([
    backendJson<{ rows: Row[]; merchants: { merchant: string; category: string; spent: string; n: number }[] }>(`/v1/spending?from=${from}&to=${month}`),
    backendJson<{ budgets: { category_id: string; monthly_limit: string }[] }>("/v1/budgets"),
  ]);
  const byId = new Map(cats.map((c) => [c.id, c]));
  const groupOf = (id: string) => byId.get(id)?.parent ?? id;
  const budget = new Map(budgets.map((b) => [b.category_id, Number(b.monthly_limit)]));
  const groups: GroupSpend[] = cats
    .filter((c) => !c.parent && c.kind === "expense")
    .map((g) => {
      const mine = rows.filter((r) => groupOf(r.category) === g.id);
      const at = (m: string) => -mine.filter((r) => r.month === m).reduce((a, r) => a + Number(r.amount), 0);
      const subs = cats
        .filter((c) => c.parent === g.id)
        .map((c) => ({ id: c.id, name: c.name, spent: -mine.filter((r) => r.month === month && r.category === c.id).reduce((a, r) => a + Number(r.amount), 0) }))
        .filter((s) => s.spent !== 0)
        .sort((a, b) => b.spent - a.spent);
      return {
        id: g.id,
        name: g.name,
        spent: at(month),
        usual: median(Array.from({ length: 6 }, (_, i) => at(addMonths(month, -6 + i)))),
        budget: budget.get(g.id) ?? null,
        subs,
      };
    })
    .filter((g) => g.spent || g.usual || g.budget)
    .sort((a, b) => b.spent - a.spent);
  const income = (m: string) => rows.filter((r) => r.month === m && byId.get(r.category)?.kind === "income").reduce((a, r) => a + Number(r.amount), 0);
  const expense = (m: string) => -rows.filter((r) => r.month === m && byId.get(r.category)?.kind === "expense").reduce((a, r) => a + Number(r.amount), 0);
  const past = Array.from({ length: 6 }, (_, i) => addMonths(month, -6 + i));
  const monthlySaving = past.reduce((a, m) => a + income(m) - expense(m), 0) / 6;
  return { groups, merchants, monthlySaving };
}
