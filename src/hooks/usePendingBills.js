import { useEffect, useState } from "react"
import { supabase } from "../lib/supabaseClient"

// How many scanned or emailed bills are waiting for someone to review and approve them.
// Refreshes every minute and whenever the tab comes back into view.
export function usePendingBills(storeId, enabled = true) {
  const [count, setCount] = useState(0)

  useEffect(() => {
    if (!storeId || !enabled) { setCount(0); return }
    let alive = true
    async function refresh() {
      const { count: n, error } = await supabase
        .from("pending_documents")
        .select("id", { count: "exact", head: true })
        .eq("store_id", storeId)
        .eq("doc_type", "purchase_bill")
        .eq("status", "ready_for_review")
      if (alive) setCount(error ? 0 : (n || 0))
    }
    refresh()
    const timer = setInterval(refresh, 60000)
    const onVisible = () => { if (document.visibilityState === "visible") refresh() }
    document.addEventListener("visibilitychange", onVisible)
    return () => { alive = false; clearInterval(timer); document.removeEventListener("visibilitychange", onVisible) }
  }, [storeId, enabled])

  return count
}
