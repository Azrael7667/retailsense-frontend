import { useEffect, useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import { ClipboardList, Search, MessageCircle, Mail, ChevronRight, Plus, X, Truck } from "lucide-react"
import toast from "react-hot-toast"
import { supabase } from "../../lib/supabaseClient"
import { useStoreId } from "../../hooks/useStoreId"

// Same look as the Purchase page: navy + lime, full width, dark-mode aware.
const PRIMARY_BTN = "bg-slate-900 hover:bg-slate-800 text-white dark:bg-lime-300 dark:hover:bg-lime-400 dark:text-slate-900"
const FIELD = "border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-slate-900 dark:text-white placeholder-gray-400 focus:outline-none focus:border-lime-500 focus:ring-2 focus:ring-lime-200 dark:focus:ring-lime-900 transition-colors"
const CARD = "flex-1 min-h-0 flex flex-col bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 overflow-hidden shadow-sm"
const SCROLL = "flex-1 min-h-[200px] overflow-y-auto slim-scroll"
const THEAD = "sticky top-0 z-[1] bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800"
const TH = "text-left px-5 py-4 text-[15px] font-bold text-slate-700 dark:text-gray-200 whitespace-nowrap"
const TD = "px-5 py-4 text-[15px]"
const TROW = "hover:bg-lime-50 dark:hover:bg-gray-800 transition-colors cursor-pointer"
const FOOTER = "shrink-0 px-5 py-3 border-t border-gray-100 dark:border-gray-800 text-right text-sm text-gray-500"

const TABS = [["all", "All"], ["draft", "Drafts"], ["sent", "Sent"]]

// "Today, 1:40 AM" / "Yesterday, 4:15 PM" / "6 Dec 2026"
function when(iso) {
  if (!iso) return "—"
  const d = new Date(iso)
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
  if (day === today) return `Today, ${time}`
  if (day === today - 86400000) return `Yesterday, ${time}`
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
}

const qty = (n) => String(Math.round(Number(n) * 1000) / 1000)

function StatusPill({ status }) {
  const sent = status === "sent"
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${
      sent ? "bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-400" : "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-400"
    }`}>
      <span className={`w-1.5 h-1.5 rounded-full ${sent ? "bg-green-500" : "bg-amber-500"}`} />
      {sent ? "Sent" : "Draft"}
    </span>
  )
}

function Initial({ name }) {
  return (
    <span className="w-9 h-9 shrink-0 rounded-lg bg-lime-100 dark:bg-lime-950 text-slate-800 dark:text-lime-300 text-sm font-bold flex items-center justify-center">
      {(name || "?").trim().charAt(0).toUpperCase()}
    </span>
  )
}

// Every supplier order in one place. Opening one goes to that supplier's Order list, where it is edited and sent.
export default function Orders() {
  const { storeId } = useStoreId()
  const navigate = useNavigate()
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState("all")
  const [search, setSearch] = useState("")
  const [picker, setPicker] = useState(false)

  useEffect(() => { if (storeId) load() }, [storeId])

  async function load() {
    setLoading(true)
    const { data, error } = await supabase
      .from("supplier_orders")
      .select("id, status, sent_at, sent_via, updated_at, supplier_id, suppliers(name), supplier_order_items(item_name, quantity, unit, position)")
      .eq("store_id", storeId)
      .order("updated_at", { ascending: false })
    if (error) toast.error(error.message)
    setOrders(data || [])
    setLoading(false)
  }

  const items = (o) => (o.supplier_order_items || []).slice().sort((a, b) => a.position - b.position)
  const real = useMemo(() => orders.filter((o) => items(o).length > 0 || o.status === "sent"), [orders])   // an emptied draft is not an order

  const counts = useMemo(() => ({
    all: real.length,
    draft: real.filter((o) => o.status === "draft").length,
    sent: real.filter((o) => o.status === "sent").length,
  }), [real])

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    return real
      .filter((o) => tab === "all" || o.status === tab)
      .filter((o) => !q || (o.suppliers?.name || "").toLowerCase().includes(q)
        || items(o).some((it) => it.item_name.toLowerCase().includes(q)))
  }, [real, tab, search])

  const open = (supplierId) => navigate("/suppliers", { state: { selectSupplierId: supplierId, openTab: "orders" } })

  return (
    <div className="p-6 flex flex-col h-[calc(100vh-72px)]">
      <div className="flex items-center justify-between mb-5 shrink-0">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Supplier Orders</h1>
          <p className="text-sm text-gray-500 mt-0.5">Lists you are building and orders you have sent. Open one to edit or send it.</p>
        </div>
        <button onClick={() => setPicker(true)} className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg ${PRIMARY_BTN}`}>
          <Plus size={15} /> New Order
        </button>
      </div>

      <div className="flex items-center gap-3 flex-wrap mb-4 shrink-0">
        <div className="inline-flex p-1 rounded-lg bg-gray-100 dark:bg-gray-800">
          {TABS.map(([key, label]) => (
            <button key={key} onClick={() => setTab(key)}
              className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${
                tab === key
                  ? "bg-white dark:bg-gray-900 text-slate-900 dark:text-white shadow-sm"
                  : "text-gray-500 hover:text-slate-800 dark:hover:text-gray-200"
              }`}>
              {label} <span className="ml-1 text-xs text-gray-400">{counts[key]}</span>
            </button>
          ))}
        </div>
        <div className="relative w-72 max-w-full">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search supplier or item…"
            className={`w-full pl-10 pr-9 py-2 text-sm ${FIELD}`} />
          {search && (
            <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"><X size={14} /></button>
          )}
        </div>
      </div>

      <div className={CARD}>
        <div className={SCROLL}>
          <table className="w-full">
            <thead className={THEAD}>
              <tr>
                <th className={TH}>Supplier</th>
                <th className={TH}>Items</th>
                <th className={TH}>Status</th>
                <th className={TH}>Last activity</th>
                <th className={TH}>Sent via</th>
                <th className="w-12" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {loading ? (
                <tr><td colSpan={6} className="text-center py-14 text-gray-400">Loading…</td></tr>
              ) : shown.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-14">
                    <ClipboardList size={44} className="mx-auto text-gray-200 dark:text-gray-700 mb-2" />
                    <p className="text-gray-400">{real.length === 0 ? "No orders yet" : "No orders match your search"}</p>
                    {real.length === 0 && (
                      <button onClick={() => setPicker(true)} className="mt-3 text-sm font-medium text-lime-700 dark:text-lime-400 hover:underline">
                        Start your first order
                      </button>
                    )}
                  </td>
                </tr>
              ) : shown.map((o) => {
                const list = items(o)
                return (
                  <tr key={o.id} onClick={() => open(o.supplier_id)} className={TROW}>
                    <td className={TD}>
                      <div className="flex items-center gap-3 min-w-0">
                        <Initial name={o.suppliers?.name} />
                        <span className="font-semibold text-slate-900 dark:text-white truncate">{o.suppliers?.name || "—"}</span>
                      </div>
                    </td>
                    <td className={`${TD} max-w-[22rem]`}>
                      {list.length === 0 ? <span className="text-gray-400">—</span> : (
                        <>
                          <p className="text-[14px] text-slate-700 dark:text-gray-300 truncate">
                            {list.slice(0, 2).map((it) => `${it.item_name} × ${qty(it.quantity)}${it.unit ? " " + it.unit : ""}`).join(", ")}
                          </p>
                          <p className="text-[12px] text-gray-400 mt-0.5">
                            {list.length} item{list.length !== 1 ? "s" : ""}{list.length > 2 ? ` · +${list.length - 2} more` : ""}
                          </p>
                        </>
                      )}
                    </td>
                    <td className={TD}><StatusPill status={o.status} /></td>
                    <td className={`${TD} text-[14px] text-gray-500 whitespace-nowrap`}>{when(o.status === "sent" ? o.sent_at : o.updated_at)}</td>
                    <td className={`${TD} text-[14px] text-gray-500 whitespace-nowrap`}>
                      {o.sent_via === "whatsapp" && <span className="inline-flex items-center gap-1.5"><MessageCircle size={14} className="text-green-600" /> WhatsApp</span>}
                      {o.sent_via === "email" && <span className="inline-flex items-center gap-1.5"><Mail size={14} className="text-slate-500" /> Email</span>}
                      {!o.sent_via && "—"}
                    </td>
                    <td className="pr-4 text-gray-300"><ChevronRight size={18} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className={FOOTER}>
          Showing <span className="font-bold text-slate-900 dark:text-white">{shown.length}</span> of {real.length} order{real.length !== 1 ? "s" : ""}
        </div>
      </div>

      {picker && <SupplierPicker storeId={storeId} onClose={() => setPicker(false)} onPick={open} />}
    </div>
  )
}

// "New Order": choose the supplier, then the order list opens on their page.
function SupplierPicker({ storeId, onClose, onPick }) {
  const [suppliers, setSuppliers] = useState([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState("")

  useEffect(() => {
    supabase.from("suppliers").select("id, name, phone").eq("store_id", storeId).order("name")
      .then(({ data }) => { setSuppliers(data || []); setLoading(false) })
  }, [storeId])

  const list = suppliers.filter((s) => !q.trim() || s.name.toLowerCase().includes(q.trim().toLowerCase()))

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div onClick={onClose} className="absolute inset-0 bg-black/30 backdrop-blur-sm" />
      <div className="relative w-full max-w-md bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-gray-100 dark:border-gray-800 flex flex-col max-h-[80vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-gray-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Order from which supplier?</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-400"><X size={18} /></button>
        </div>
        <div className="px-6 pt-4">
          <div className="relative">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search suppliers…" className={`w-full pl-10 pr-3 py-2 text-sm ${FIELD}`} />
          </div>
        </div>
        <div className="p-3 overflow-y-auto slim-scroll">
          {loading ? <p className="p-4 text-sm text-gray-400 text-center">Loading…</p>
            : list.length === 0 ? (
              <div className="p-6 text-center">
                <Truck size={32} className="mx-auto text-gray-200 dark:text-gray-700 mb-2" />
                <p className="text-sm text-gray-400">{suppliers.length === 0 ? "Add a supplier first (Suppliers page)." : "No supplier matches."}</p>
              </div>
            ) : list.map((s) => (
              <button key={s.id} onClick={() => onPick(s.id)}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left hover:bg-lime-50 dark:hover:bg-gray-800 transition-colors">
                <Initial name={s.name} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{s.name}</p>
                  <p className="text-xs text-gray-400">{s.phone || "No phone saved"}</p>
                </div>
                <ChevronRight size={16} className="text-gray-300" />
              </button>
            ))}
        </div>
      </div>
    </div>
  )
}
