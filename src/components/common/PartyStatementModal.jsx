import { useState } from "react"
import { X, FileText, FileSpreadsheet } from "lucide-react"
import toast from "react-hot-toast"
import { supabase } from "../../lib/supabaseClient"
import { useStoreId } from "../../hooks/useStoreId"
import { useCalendarStore } from "../../store/calendarStore"
import DateRangeDropdown from "./DateRangeDropdown"
import { shortDocNumber } from "../../utils/docNumber"
import { buildStatement, downloadStatementPdf, downloadStatementExcel } from "../../utils/partyStatement"

const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n))

/**
 * Party statement dialog for a customer or supplier.
 * `events` are the ledger events the page already loaded; sales returns
 * (customer side) and line items (when "With items" is ticked) are fetched here.
 */
export default function PartyStatementModal({ open, onClose, party, partyType, events }) {
  const { storeId } = useStoreId()
  const calType = useCalendarStore((s) => s.calendarType)
  const [range, setRange] = useState({ from: "", to: "" })
  const [withItems, setWithItems] = useState(false)
  const [busy, setBusy] = useState("")

  if (!open || !party) return null

  async function loadExtras() {
    const all = [...events]

    // Customer ledger on the page has no returns, so add them here
    if (partyType === "customer") {
      const { data: rets } = await supabase.from("sales_returns")
        .select("id, return_number, return_date, total_return_amount, credit_applied_amount, cash_refunded_amount, created_at")
        .eq("customer_id", party.id)
      for (const r of rets || []) {
        const credit = r.credit_applied_amount || 0
        const cash = r.cash_refunded_amount || 0
        const parts = []
        if (credit > 0) parts.push(`Reduced from receivable Rs. ${credit.toLocaleString("en-IN")}`)
        if (cash > 0) parts.push(`Cash refunded Rs. ${cash.toLocaleString("en-IN")}`)
        all.push({
          kind: "sales_return", id: r.id,
          label: r.return_number ? `Sales Return ${shortDocNumber(r.return_number, r.return_date)}` : "Sales Return",
          date: r.return_date,
          sortKey: r.return_date + "B" + (r.created_at || ""),
          total: r.total_return_amount, remarks: parts.join(" · "), effect: -credit,
        })
      }
    }

    // Line items for invoices / purchase bills
    const itemsByDoc = {}
    if (withItems) {
      const isCust = partyType === "customer"
      const docKind = isCust ? "invoice" : "purchase"
      const table = isCust ? "invoice_items" : "purchase_items"
      const fk = isCust ? "invoice_id" : "purchase_id"
      const ids = all.filter((e) => e.kind === docKind).map((e) => e.id)
      for (const part of chunk(ids, 100)) {
        const { data } = await supabase.from(table).select("*").in(fk, part)
        for (const it of data || []) {
          const qty = Number(it.quantity) || 0
          const rate = Number(it.unit_price) || 0
          ;(itemsByDoc[it[fk]] ||= []).push({
            name: it.product_name || "Item", qty, rate,
            amount: it.total != null ? Number(it.total) : qty * rate,
          })
        }
      }
    }
    return { all, itemsByDoc }
  }

  async function run(kind) {
    setBusy(kind)
    try {
      const [{ all, itemsByDoc }, { data: store }] = await Promise.all([
        loadExtras(),
        supabase.from("stores").select("name, address, phone, pan_number").eq("id", storeId).single(),
      ])
      const statement = buildStatement(all, range, itemsByDoc)
      if (!statement.rows.length && Math.abs(statement.opening) < 0.005) {
        toast.error("No transactions in this period")
        return
      }
      const args = { store, party, partyType, range, calType, withItems, statement }
      if (kind === "pdf") await downloadStatementPdf(args)
      else await downloadStatementExcel(args)
      toast.success(kind === "pdf" ? "Statement PDF downloaded" : "Statement Excel downloaded")
    } catch (e) {
      console.error("Statement export failed:", e)
      toast.error("Could not create the statement")
    } finally {
      setBusy("")
    }
  }

  const BTN = "inline-flex items-center justify-center gap-2 h-10 px-4 rounded-[10px] text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative w-full max-w-md bg-white dark:bg-gray-900 rounded-2xl shadow-xl border border-gray-200 dark:border-gray-800">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-gray-800">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-gray-900 dark:text-white">Party Statement</h2>
            <p className="text-xs text-gray-400 truncate">{party.name}</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"><X size={18} /></button>
        </div>

        <div className="px-6 py-5 space-y-4">
          <div>
            <label className="block text-[13px] font-medium text-slate-700 dark:text-gray-300 mb-1.5">Period</label>
            <DateRangeDropdown from={range.from} to={range.to} onApply={({ from, to }) => setRange({ from: from || "", to: to || "" })} />
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-gray-300 cursor-pointer select-none">
            <input type="checkbox" checked={withItems} onChange={(e) => setWithItems(e.target.checked)}
              className="w-4 h-4 accent-lime-500" />
            Include items under each {partyType === "customer" ? "invoice" : "purchase"}
          </label>
        </div>

        <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-gray-100 dark:border-gray-800">
          <button onClick={() => run("excel")} disabled={!!busy}
            className={`${BTN} border border-gray-200 dark:border-gray-700 text-slate-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800`}>
            <FileSpreadsheet size={15} /> {busy === "excel" ? "Preparing…" : "Excel"}
          </button>
          <button onClick={() => run("pdf")} disabled={!!busy}
            className={`${BTN} bg-slate-900 hover:bg-slate-800 text-white dark:bg-lime-300 dark:hover:bg-lime-400 dark:text-slate-900`}>
            <FileText size={15} /> {busy === "pdf" ? "Preparing…" : "Download PDF"}
          </button>
        </div>
      </div>
    </div>
  )
}
