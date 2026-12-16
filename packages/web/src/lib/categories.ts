import { backendJson } from "@/lib/api";

export interface Category {
  id: string;
  name: string;
  kind: "expense" | "income" | "transfer" | "savings";
  parent?: string;
}

export async function categories() {
  const { categories } = await backendJson<{ categories: Category[] }>("/v1/categories");
  const byId = new Map(categories.map((c) => [c.id, c]));
  const label = (id: string | null | undefined) => {
    const c = id ? byId.get(id) : undefined;
    return c ? c.name : "Uncategorised";
  };
  return { categories, byId, label };
}
