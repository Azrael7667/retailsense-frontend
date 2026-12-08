// Which permission flags unlock which screen. A person needs ANY ONE of the flags listed.
// The owner always has everything. Keep in step with RULES in the backend's middleware/permissions.py.
const group = (p) => [`${p}_view`, `${p}_create`, `${p}_edit`, `${p}_delete`]

export const ACCESS = {
  "/pos":              ["sales_create"],
  "/inventory":        [...group("item"), "adjustments_create", "adjustments_edit", "adjustments_delete", "item_category_view", "item_category_edit"],
  "/customers":        group("customer"),
  "/suppliers":        ["supplier_create", "supplier_edit", "supplier_delete", "purchase_view"],
  "/sales":            group("sales"),
  "/sales/create":     ["sales_create"],
  "/payment-in":       group("sales"),
  "/quotations":       group("sales"),
  "/quotations/create": ["sales_create"],
  "/sales-return":     group("sales"),
  "/purchase":         group("purchase"),
  "/purchase/create":  ["purchase_create"],
  "/payment-out":      group("purchase"),
  "/purchase-return":  group("purchase"),
  "/orders":           ["supplier_create", "supplier_edit", "supplier_delete", "purchase_view", "purchase_create", "purchase_edit"],
  "/reports": [
    "reports_business_status", "reports_homepage_stats", "reports_income_expense",
    "reports_item", "reports_party", "reports_transaction",
  ],
}

// "/sales/create" must match before "/sales"
export function requiredFor(path) {
  const keys = Object.keys(ACCESS).sort((a, b) => b.length - a.length)
  const hit = keys.find((k) => path === k || path.startsWith(k + "/"))
  return hit ? ACCESS[hit] : null      // null = open to every signed-in member
}
