import { day, money } from "@/lib/format";

export interface Txn {
  id: string;
  booking_date: string;
  amount: string;
  text: string;
  counterparty: string | null;
  category_hint: string | null;
  account_kind?: string;
}

export function TxnRow({ t }: { t: Txn }) {
  const amount = Number(t.amount);
  return (
    <li className="flex items-center gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{t.counterparty || t.text}</p>
        <p className="truncate text-xs text-muted-foreground">
          {day(t.booking_date)}
          {t.category_hint ? ` · ${t.category_hint}` : ""}
          {t.account_kind === "card" ? " · Card" : ""}
        </p>
      </div>
      <span className={`shrink-0 tabular-nums ${amount > 0 ? "text-good" : ""}`}>{money(amount)}</span>
    </li>
  );
}
