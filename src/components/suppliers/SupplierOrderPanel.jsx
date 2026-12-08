import { useEffect, useMemo, useRef, useState } from "react"
import { Plus, Trash2, Save, MessageCircle, Mail, History, RotateCcw, ClipboardList, PackageMinus } from "lucide-react"
import toast from "react-hot-toast"
import { supabase } from "../../lib/supabaseClient"
import { useAuthStore } from "../../store/authStore"
import { confirmDialog } from "../common/ConfirmDialog"
import { buildOrderText, mailtoUrl, normalizePhoneNP, whatsappUrl } from "../../utils/orderMessage"

const FIELD = "w-full px-3 py-2 text-sm bg-white border border-gray-200 rounded-lg text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-lime-400/40 focus:border-lime-500 transition-colors"
const BTN_DARK = "inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-white bg-gray-900 hover:bg-gray-800 rounded-full transition-colors disabled:opacity-50"
const BTN_OUTLINE = "inline-flex items-center justify-center gap-1.5 px-3 py-2 text-[13px] font-medium text-gray-700 bg-white border border-gray-200 hover:bg-gray-50 rounded-xl transition-colors disabled:opacity-50"
const BTN_GREEN = "inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-white bg-green-600 hover:bg-green-700 rounded-full transition-colors disabled:opacity-50"
const TH = "px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap"

const UNITS = ["pcs", "set", "box", "pair", "kg", "ltr", "m", "dozen", "carton", "packet"]

let keySeed = 0
const newRow = (over = {}) => ({ key: `r${++keySeed}`, product_id: null, item_name: "", quantity: "1", unit: "pcs", note: "", ...over })
const fromDb = (it) => newRow({
  product_id: it.product_id, item_name: it.item_name, quantity: String(it.quantity ?? 1), unit: it.unit || "", note: it.note || "",
})

// One order list per supplier: build it row by row, then send it by WhatsApp or e-mail.
export default function SupplierOrderPanel({ supplier, contacts, storeId, storeName }) {
  const user = useAuthStore((s) => s.user)
  const [loading, setLoading] = useState(true)
  const [order, setOrder] = useState(null)             // the saved draft row (null until the first save)
  const [rows, setRows] = useState([newRow()])
  const [note, setNote] = useState("")
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [history, setHistory] = useState([])
  const [showHistory, setShowHistory] = useState(false)
  const [products, setProducts] = useState([])
  const [numberChoice, setNumberChoice] = useState("")
  const [showPreview, setShowPreview] = useState(false)
  const [focusKey, setFocusKey] = useState(null)
  const [suggesting, setSuggesting] = useState(false)
  const supplierRef = useRef(supplier.id)

  // every number we can message: the supplier's own phone first, then the extra ones
  const numbers = useMemo(() => {
    const seen = new Set()
    const list = []
    const add = (label, phone) => {
      const d = normalizePhoneNP(phone)
      if (!d || seen.has(d)) return
      seen.add(d)
      list.push({ label, phone, digits: d })
    }
    add("Main", supplier.phone)
    ;(contacts || []).forEach((c) => add(c.label || "Other", c.phone))
    return list
  }, [supplier.phone, contacts])

  useEffect(() => {
    if (!numbers.find((n) => n.digits === numberChoice)) setNumberChoice(numbers[0]?.digits || "")
  }, [numbers])

  useEffect(() => {
    if (!storeId) return
    supabase.from("products").select("id, name, unit").eq("store_id", storeId).eq("is_active", true).order("name")
      .then(({ data }) => setProducts(data || []))
  }, [storeId])

  useEffect(() => { supplierRef.current = supplier.id; load() }, [supplier.id])

  async function load() {
    setLoading(true)
    const { data, error } = await supabase
      .from("supplier_orders")
      .select("*, supplier_order_items(*)")
      .eq("supplier_id", supplier.id)
      .order("updated_at", { ascending: false })
    if (supplierRef.current !== supplier.id) return
    if (error) { toast.error(error.message); setLoading(false); return }
    const draft = (data || []).find((o) => o.status === "draft") || null
    setOrder(draft)
    const items = (draft?.supplier_order_items || []).slice().sort((a, b) => a.position - b.position)
    setRows(items.length ? items.map(fromDb) : [newRow()])
    setNote(draft?.notes || "")
    setHistory((data || []).filter((o) => o.status === "sent").slice(0, 20))
    setDirty(false)
    setLoading(false)
  }

  const patchRow = (key, patch) => { setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r))); setDirty(true) }
  const removeRow = (key) => { setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.key !== key) : [newRow()])); setDirty(true) }
  const addRow = (focus = false) => {
    const r = newRow()
    setRows((rs) => [...rs, r]); setDirty(true)
    if (focus === true) setFocusKey(r.key)
  }
  const step = (key, delta) => {
    setRows((rs) => rs.map((r) => {
      if (r.key !== key) return r
      const q = parseFloat(r.quantity) || 0
      return { ...r, quantity: String(Math.max(0, Math.round((q + delta) * 1000) / 1000)) }
    }))
    setDirty(true)
  }

  useEffect(() => {
    if (!focusKey) return
    document.querySelector(`[data-name-input="${focusKey}"]`)?.focus()
    setFocusKey(null)
  }, [focusKey, rows])

  // typing an item name that matches an inventory item links it and fills its unit
  function onNameChange(key, value) {
    const hit = products.find((p) => p.name.toLowerCase() === value.trim().toLowerCase())
    patchRow(key, hit ? { item_name: value, product_id: hit.id, unit: hit.unit || "pcs", hint: "" } : { item_name: value, product_id: null, hint: "" })
  }

  const filled = rows.filter((r) => r.item_name.trim())

  function validated() {
    if (filled.length === 0) { toast.error("Add at least one item"); return null }
    for (const r of filled) {
      const q = parseFloat(r.quantity)
      if (!Number.isFinite(q) || q <= 0) { toast.error(`Enter a quantity for "${r.item_name}"`); return null }
    }
    return filled.map((r) => ({ ...r, quantity: parseFloat(r.quantity) }))
  }

  // Saves the list. New rows are inserted before the old ones are removed, so a failure never loses the list.
  async function persist(items, extra = {}) {
    let orderId = order?.id
    const now = new Date().toISOString()
    if (!orderId) {
      const { data, error } = await supabase.from("supplier_orders")
        .insert({ store_id: storeId, supplier_id: supplier.id, status: "draft", notes: note || null, created_by: user?.id || null, ...extra })
        .select().single()
      if (error) throw error
      orderId = data.id
    } else {
      const { error } = await supabase.from("supplier_orders")
        .update({ notes: note || null, updated_at: now, ...extra }).eq("id", orderId)
      if (error) throw error
    }
    const oldIds = (order?.supplier_order_items || []).map((i) => i.id)
    if (items.length) {
      const { error } = await supabase.from("supplier_order_items").insert(items.map((r, i) => ({
        order_id: orderId, product_id: r.product_id, item_name: r.item_name.trim(), quantity: r.quantity,
        unit: r.unit?.trim() || null, note: r.note?.trim() || null, position: i,
      })))
      if (error) throw error
    }
    if (oldIds.length) {
      const { error } = await supabase.from("supplier_order_items").delete().in("id", oldIds)
      if (error) throw error
    }
    return orderId
  }

  // Items this supplier has sold us before (from past purchase bills) that are now at or below their reorder level.
  // Suggested quantity = reorder level - current stock (at least 1).
  async function addLowStock() {
    setSuggesting(true)
    try {
      const ids = new Set()
      for (let from = 0; from < 10000; from += 1000) {                 // page through the purchase history
        const { data, error } = await supabase
          .from("purchase_items")
          .select("product_id, purchases!inner(supplier_id)")
          .eq("purchases.supplier_id", supplier.id)
          .not("product_id", "is", null)
          .range(from, from + 999)
        if (error) throw error
        data.forEach((r) => ids.add(r.product_id))
        if (data.length < 1000) break
      }
      if (ids.size === 0) {
        toast("No purchase history with this supplier yet, so there is nothing to suggest.")
        return
      }

      const all = [...ids]
      const prods = []
      for (let i = 0; i < all.length; i += 150) {
        const { data, error } = await supabase.from("products")
          .select("id, name, unit, stock_quantity, reorder_level, is_active")
          .in("id", all.slice(i, i + 150))
        if (error) throw error
        prods.push(...data)
      }
      const low = prods
        .filter((p) => p.is_active !== false && Number(p.stock_quantity || 0) <= Number(p.reorder_level || 0))
        .sort((a, b) => a.name.localeCompare(b.name))
      if (low.length === 0) {
        toast.success("Nothing from this supplier is low on stock.")
        return
      }

      const onList = new Set(rows.filter((r) => r.item_name.trim()).map((r) => r.product_id || r.item_name.trim().toLowerCase()))
      const fresh = low.filter((p) => !onList.has(p.id) && !onList.has(p.name.toLowerCase()))
      if (fresh.length === 0) {
        toast("All the low-stock items are already on your list.")
        return
      }
      const added = fresh.map((p) => {
        const stock = Number(p.stock_quantity || 0)
        const reorder = Number(p.reorder_level || 0)
        return newRow({
          product_id: p.id, item_name: p.name, unit: p.unit || "pcs",
          quantity: String(Math.max(1, Math.round((reorder - stock) * 1000) / 1000)),
          hint: `In stock ${stock}, reorder level ${reorder}`,
        })
      })
      setRows((rs) => [...rs.filter((r) => r.item_name.trim()), ...added])
      setDirty(true)
      toast.success(`Added ${added.length} low-stock item${added.length !== 1 ? "s" : ""}. Check the quantities before sending.`)
    } catch (e) {
      toast.error(e.message || "Could not look up low-stock items")
    } finally {
      setSuggesting(false)
    }
  }

  async function handleSave() {
    if (filled.length === 0 && !order) { toast("Nothing to save yet"); return }
    const items = filled.length ? validated() : []
    if (!items) return
    setSaving(true)
    try {
      await persist(items)
      toast.success("Order list saved")
      await load()
    } catch (e) { toast.error(e.message || "Could not save") }
    setSaving(false)
  }

  async function handleSend(channel) {
    const items = validated()
    if (!items) return
    let link
    const text = buildOrderText({ storeName, supplierName: supplier.name, items, note })
    if (channel === "whatsapp") {
      if (!numberChoice) return toast.error("Add a phone number for this supplier first")
      link = whatsappUrl(numberChoice, text)
    } else {
      if (!supplier.email) return toast.error("This supplier has no email saved. Add it under Manage Supplier.")
      link = mailtoUrl(supplier.email, `Order from ${storeName || "our shop"}`, text)
    }
    // Open WhatsApp / the mail app right away (the browser only allows this straight after the click)
    if (channel === "whatsapp") window.open(link, "_blank", "noopener")
    else window.location.href = link

    setSaving(true)
    try {
      await persist(items, { status: "sent", sent_at: new Date().toISOString(), sent_via: channel })
      toast.success(channel === "whatsapp" ? "Order opened in WhatsApp and marked as sent" : "Order opened in your mail app and marked as sent")
      await load()
    } catch (e) { toast.error(e.message || "Opened, but could not mark as sent") }
    setSaving(false)
  }

  async function handleClear() {
    if (!order && filled.length === 0) return
    const ok = await confirmDialog({ title: "Clear this list?", message: "All items on the current list will be removed.", confirmText: "Clear", variant: "danger" })
    if (!ok) return
    setSaving(true)
    if (order) {
      const { error } = await supabase.from("supplier_orders").delete().eq("id", order.id)
      if (error) { toast.error(error.message); setSaving(false); return }
    }
    setNote("")
    await load()
    setSaving(false)
  }

  function useAgain(o) {
    const items = (o.supplier_order_items || []).slice().sort((a, b) => a.position - b.position).map(fromDb)
    setRows((rs) => [...rs.filter((r) => r.item_name.trim()), ...items])
    setDirty(true)
    toast.success(`${items.length} item${items.length !== 1 ? "s" : ""} added to the list`)
    window.scrollTo?.({ top: 0 })
  }

  async function deleteHistory(o) {
    const ok = await confirmDialog({ title: "Delete this sent order?", message: "It will be removed from the history.", confirmText: "Delete", variant: "danger" })
    if (!ok) return
    const { error } = await supabase.from("supplier_orders").delete().eq("id", o.id)
    if (error) return toast.error(error.message)
    setHistory((h) => h.filter((x) => x.id !== o.id))
  }

  if (loading) return <div className="p-6 text-sm text-gray-400">Loading order list…</div>

  return (
    <div className="flex-1 min-h-0 overflow-auto slim-scroll p-5 space-y-4">
      <datalist id="order-products">{products.map((p) => <option key={p.id} value={p.name} />)}</datalist>
      <datalist id="order-units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm">
        <div className="flex items-center gap-2.5 px-5 py-3.5 border-b border-gray-100">
          <ClipboardList size={15} className="text-gray-400" />
          <h3 className="text-sm font-bold text-gray-900">
            Order list <span className="text-xs font-normal text-gray-400">({filled.length} item{filled.length !== 1 ? "s" : ""})</span>
          </h3>
          {dirty && <span className="text-[11px] font-medium text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full">Unsaved changes</span>}
          <div className="flex-1" />
          <button onClick={handleClear} disabled={saving} className={`${BTN_OUTLINE} !text-red-600 !border-red-200 hover:!bg-red-50`}>
            <Trash2 size={13} /> Clear
          </button>
          <button onClick={handleSave} disabled={saving} className={BTN_OUTLINE}>
            <Save size={13} /> {saving ? "Saving…" : "Save list"}
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[640px]">
            <thead className="bg-gray-50">
              <tr>
                <th className={`${TH} w-10`}>#</th>
                <th className={TH}>Item</th>
                <th className={`${TH} w-40`}>Quantity</th>
                <th className={`${TH} w-28`}>Unit</th>
                <th className={TH}>Note</th>
                <th className={`${TH} w-10`} />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.key} className="border-t border-gray-50 align-top">
                  <td className="px-3 py-2 text-xs text-gray-400 pt-3.5">{i + 1}</td>
                  <td className="px-3 py-2">
                    <input list="order-products" data-name-input={r.key} value={r.item_name} onChange={(e) => onNameChange(r.key, e.target.value)}
                      placeholder="Item name" className={FIELD} />
                    {r.hint ? <p className="text-[10px] text-amber-700 mt-0.5">{r.hint}</p> : r.product_id ? <p className="text-[10px] text-lime-700 mt-0.5">Linked to inventory</p> : null}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-stretch">
                      <button type="button" onClick={() => step(r.key, -1)} tabIndex={-1}
                        className="w-8 shrink-0 rounded-l-lg border border-r-0 border-gray-200 bg-gray-50 text-gray-500 hover:bg-gray-100 text-base leading-none">−</button>
                      <input type="number" min="0" step="any" value={r.quantity} onChange={(e) => patchRow(r.key, { quantity: e.target.value })}
                        className="w-full min-w-0 px-1 py-2 text-sm text-center bg-white border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-lime-400/40 focus:border-lime-500" />
                      <button type="button" onClick={() => step(r.key, 1)} tabIndex={-1}
                        className="w-8 shrink-0 rounded-r-lg border border-l-0 border-gray-200 bg-gray-50 text-gray-500 hover:bg-gray-100 text-base leading-none">+</button>
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <input list="order-units" value={r.unit} onChange={(e) => patchRow(r.key, { unit: e.target.value })} placeholder="pcs" className={FIELD} />
                  </td>
                  <td className="px-3 py-2">
                    <input value={r.note} onChange={(e) => patchRow(r.key, { note: e.target.value })} placeholder="Optional, e.g. brand or size" className={FIELD}
                      onKeyDown={(e) => { if (e.key === "Enter" && i === rows.length - 1) { e.preventDefault(); addRow(true) } }} />
                  </td>
                  <td className="px-3 py-2 pt-2.5">
                    <button onClick={() => removeRow(r.key)} className="p-1.5 rounded-lg text-gray-300 hover:text-red-500 hover:bg-red-50" title="Remove row">
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-3 border-t border-gray-50">
          <div className="flex items-center gap-4 flex-wrap">
            <button onClick={() => addRow(true)} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-lime-700 hover:text-lime-800">
              <Plus size={14} /> Add item
            </button>
            <button onClick={addLowStock} disabled={suggesting}
              title="Adds items bought from this supplier before that are at or below their reorder level"
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-amber-700 hover:text-amber-800 disabled:opacity-50">
              <PackageMinus size={14} /> {suggesting ? "Checking stock…" : "Add low-stock items"}
            </button>
          </div>
        </div>

        <div className="px-5 pb-4">
          <label className="block text-xs font-medium text-gray-700 mb-1.5">Message to the supplier (optional)</label>
          <textarea value={note} onChange={(e) => { setNote(e.target.value); setDirty(true) }} rows={2}
            placeholder="e.g. Please deliver by Friday" className={`${FIELD} resize-none`} />
        </div>

        {showPreview && (
          <div className="px-5 pb-4">
            <p className="text-xs font-medium text-gray-700 mb-1.5">This is exactly what will be sent</p>
            <pre className="whitespace-pre-wrap text-[13px] leading-relaxed text-gray-700 bg-gray-50 border border-gray-100 rounded-xl p-4 font-sans">
              {filled.length ? buildOrderText({ storeName, supplierName: supplier.name, items: filled.map((r) => ({ ...r, quantity: parseFloat(r.quantity) || 0 })), note }) : "Add at least one item to see the message."}
            </pre>
          </div>
        )}

        <div className="sticky bottom-0 z-10 flex items-center gap-2.5 flex-wrap px-5 py-3.5 border-t border-gray-100 bg-gray-50 rounded-b-2xl shadow-[0_-6px_12px_-8px_rgba(0,0,0,0.12)]">
          <button onClick={() => setShowPreview((v) => !v)} className={BTN_OUTLINE}>{showPreview ? "Hide preview" : "Preview message"}</button>
          <div className="flex-1" />
          <span className="text-xs text-gray-500">Send to supplier:</span>
          {numbers.length > 1 && (
            <select value={numberChoice} onChange={(e) => setNumberChoice(e.target.value)} className="px-2.5 py-2 text-[13px] bg-white border border-gray-200 rounded-xl text-gray-700">
              {numbers.map((n) => <option key={n.digits} value={n.digits}>{n.label}: {n.phone}</option>)}
            </select>
          )}
          <button onClick={() => handleSend("whatsapp")} disabled={saving || numbers.length === 0}
            title={numbers.length === 0 ? "Add a phone number first" : "Opens WhatsApp with the order ready"} className={BTN_GREEN}>
            <MessageCircle size={14} /> WhatsApp{numbers.length === 1 ? ` (${numbers[0].phone})` : ""}
          </button>
          <button onClick={() => handleSend("email")} disabled={saving || !supplier.email}
            title={supplier.email ? "Opens your mail app with the order ready" : "No email saved for this supplier"} className={BTN_DARK}>
            <Mail size={14} /> Email{supplier.email ? ` (${supplier.email})` : ""}
          </button>
          <p className="text-[11px] text-gray-400 w-full">WhatsApp or your mail app opens with the order written. You press send there, and the list is saved as sent.</p>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm">
        <button onClick={() => setShowHistory((v) => !v)} className="w-full flex items-center gap-2.5 px-5 py-3.5 text-left">
          <History size={15} className="text-gray-400" />
          <span className="text-sm font-bold text-gray-900">Sent orders</span>
          <span className="text-xs text-gray-400">({history.length})</span>
          <span className="flex-1" />
          <span className="text-xs text-gray-400">{showHistory ? "Hide" : "Show"}</span>
        </button>
        {showHistory && (
          <div className="border-t border-gray-100 divide-y divide-gray-50">
            {history.length === 0 && <p className="px-5 py-4 text-sm text-gray-400">Nothing sent yet.</p>}
            {history.map((o) => {
              const items = (o.supplier_order_items || []).slice().sort((a, b) => a.position - b.position)
              return (
                <div key={o.id} className="px-5 py-3">
                  <div className="flex items-center gap-2.5">
                    <p className="text-[13px] font-medium text-gray-900">
                      {o.sent_at ? new Date(o.sent_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "—"}
                    </p>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">{o.sent_via === "email" ? "Email" : "WhatsApp"}</span>
                    <span className="text-xs text-gray-400">{items.length} item{items.length !== 1 ? "s" : ""}</span>
                    <span className="flex-1" />
                    <button onClick={() => useAgain(o)} className={BTN_OUTLINE}><RotateCcw size={12} /> Use again</button>
                    <button onClick={() => deleteHistory(o)} className="p-1.5 rounded-lg text-gray-300 hover:text-red-500 hover:bg-red-50" title="Delete"><Trash2 size={14} /></button>
                  </div>
                  <p className="text-xs text-gray-500 mt-1.5 leading-relaxed">
                    {items.map((it) => `${it.item_name} × ${it.quantity}${it.unit ? " " + it.unit : ""}`).join(" · ")}
                  </p>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
