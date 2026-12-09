import { useEffect, useState } from "react"
import { supabase } from "../lib/supabaseClient"

// Scanned or emailed bills: { ready } waiting to be reviewed and approved, { failed } that could not be read.
// Refreshes every minute and whenever the tab comes back into view.
export function usePendingBills(storeId, enabled = true) {
  const [counts, setCounts] = useState({ ready: 0, failed: 0 })

  useEffect(() => {
    if (!storeId || !enabled) { setCounts({ ready: 0, failed: 0 }); return }
    let alive = true
    async function refresh() {
      const count = (status) => supabase
        .from("pending_documents")
        .select("id", { count: "exact", head: true })
        .eq("store_id", storeId)
        .eq("doc_type", "purchase_bill")
        .eq("status", status)
      const [ready, failed] = await Promise.all([count("ready_for_review"), count("failed")])
      if (alive) setCounts({ ready: ready.error ? 0 : (ready.count || 0), failed: failed.error ? 0 : (failed.count || 0) })
    }
    refresh()
    const timer = setInterval(refresh, 60000)
    const onVisible = () => { if (document.visibilityState === "visible") refresh() }
    document.addEventListener("visibilitychange", onVisible)
    return () => { alive = false; clearInterval(timer); document.removeEventListener("visibilitychange", onVisible) }
  }, [storeId, enabled])

  return counts
}
