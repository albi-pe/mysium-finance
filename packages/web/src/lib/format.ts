const chf = new Intl.NumberFormat("de-CH", { style: "currency", currency: "CHF" });
const chf0 = new Intl.NumberFormat("de-CH", { style: "currency", currency: "CHF", maximumFractionDigits: 0 });

/** Amounts arrive as integer Rappen (bigint serialised as a string). */
export const money = (rappen: number | string | null | undefined, whole = false) =>
  (whole ? chf0 : chf).format(Number(rappen ?? 0) / 100);

export const day = (iso: string) =>
  new Date(iso).toLocaleDateString("de-CH", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "UTC" });

export const monthName = (ym: string) =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });
