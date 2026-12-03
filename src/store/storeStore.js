import { create } from "zustand"
import { persist } from "zustand/middleware"

export const useStoreStore = create(
  persist(
    (set) => ({
      stores: [],              // [{ store_id, role, is_default, stores: { name, store_type } }, ...]
      currentStoreId: null,
      currentRole: null,
      permissions: null,        // { sales_create: true, ... } for the current shop; fetched, never persisted
      setPermissions: (permissions) => set({ permissions }),
      setStores: (stores) => set({ stores }),
      setCurrentStore: (storeId, role) => set({ currentStoreId: storeId, currentRole: role, permissions: null }),
      clearStores: () => set({ stores: [], currentStoreId: null, currentRole: null, permissions: null }),
    }),
    {
      name: "retailsense-store",
      partialize: (s) => ({ stores: s.stores, currentStoreId: s.currentStoreId, currentRole: s.currentRole }),
    }
  )
)
