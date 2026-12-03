import { useEffect } from "react"
import apiClient from "../lib/apiClient"
import { useAuthStore } from "../store/authStore"
import { useStoreStore } from "../store/storeStore"
import { requiredFor } from "../lib/access"

// Role + permission flags of the signed-in person in the selected shop.
// can("sales_create", "sales_edit") is true when they hold ANY of the flags. The owner can do everything.
const inflight = new Set()   // several components use this hook; fetch once per shop

export function usePermissions() {
  const user           = useAuthStore((s) => s.user)
  const currentStoreId = useStoreStore((s) => s.currentStoreId)
  const role           = useStoreStore((s) => s.currentRole)
  const permissions    = useStoreStore((s) => s.permissions)
  const setPermissions = useStoreStore((s) => s.setPermissions)

  useEffect(() => {
    if (!user || !currentStoreId || role === "owner" || permissions !== null) return
    if (inflight.has(currentStoreId)) return
    inflight.add(currentStoreId)
    apiClient.get("/api/auth/permissions")
      .then(({ data }) => setPermissions(data.permissions || {}))
      .catch(() => setPermissions({}))                            // fail closed
      .finally(() => inflight.delete(currentStoreId))
  }, [user?.id, currentStoreId, role, permissions])

  const isOwner = role === "owner"
  const ready   = isOwner || permissions !== null

  const can = (...keys) => {
    if (isOwner) return true
    if (!permissions) return false
    return keys.some((k) => permissions[k] === true)
  }
  const canOpen = (path) => {
    const need = requiredFor(path)
    return need === null ? true : can(...need)
  }
  return { role, isOwner, ready, can, canOpen }
}
