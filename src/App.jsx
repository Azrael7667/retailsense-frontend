import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom"
import { useEffect } from "react"
import { supabase } from "./lib/supabaseClient"
import { startSessionLimit } from "./lib/sessionLimit"
import { useAuthStore } from "./store/authStore"
import { useThemeStore } from "./store/themeStore"
import { useAdminAuthStore } from "./store/adminAuthStore"
import { useStoreId } from "./hooks/useStoreId"
import { usePermissions } from "./hooks/usePermissions"
import ErrorBoundary from "./components/common/ErrorBoundary"
import Login       from "./pages/auth/Login"
import Register    from "./pages/auth/Register"
import AcceptInvite from "./pages/auth/AcceptInvite"
import Layout      from "./components/layout/Layout"
import Dashboard   from "./pages/dashboard/Dashboard"
import Inventory   from "./pages/inventory/Inventory"
import Customers   from "./pages/customers/Customers"
import Suppliers   from "./pages/suppliers/Suppliers"
import Orders from "./pages/orders/Orders"
import POS         from "./pages/pos/POS"
import Sales       from "./pages/sales/Sales"
import PaymentIn   from "./pages/payments/PaymentIn"
import Purchase    from "./pages/purchase/Purchase"
import PurchaseCreate from "./pages/purchase/PurchaseCreate"
import Quotations  from "./pages/sales/Quotations"
import QuotationCreate from "./pages/sales/QuotationCreate"
import SalesReturn from "./pages/sales/SalesReturn"
import PurchaseReturn from "./pages/purchase/PurchaseReturn"
import PaymentOut  from "./pages/payments/PaymentOut"
import PnL         from "./pages/pnl/PnL"
import Reports     from "./pages/reports/Reports"
import ReportView  from "./pages/reports/ReportView"
import Settings    from "./pages/settings/Settings"
import AIDashboard from "./pages/ai/AIDashboard"
import ManageStaff from "./pages/staff/ManageStaff"
import AdminLogin     from "./pages/admin/AdminLogin"
import AdminDashboard from "./pages/admin/AdminDashboard"
import SalesCreate from "./pages/sales/SalesCreate"   
import AppToaster from "./components/common/AppToaster"
import { ConfirmHost } from "./components/common/ConfirmDialog"

function ProtectedRoute({ children }) {
  const user = useAuthStore((s) => s.user)
  return user ? children : <Navigate to="/login" replace />
}

// Guards the platform-admin routes using adminAuthStore — completely
// separate from the regular ProtectedRoute/authStore above, since a
// platform admin's token has nothing to do with the Supabase client
// session the rest of the app tracks.
function AdminProtectedRoute({ children }) {
  const token = useAdminAuthStore((s) => s.token)
  return token ? children : <Navigate to="/admin/login" replace />
}

// Restricts a route to specific roles. Redirects to /dashboard if the
// logged-in user's role isn't in `allow`. This is a UX layer on top of
// RLS, not a replacement for it — the database policies are what
// actually enforce access if someone bypasses the UI.
// Sends the person to the dashboard when their permissions don't unlock this page.
function PermGate({ path, children }) {
  const { ready, canOpen } = usePermissions()
  if (!ready) return null
  if (!canOpen(path)) return <Navigate to="/dashboard" replace />
  return children
}

function RoleGate({ allow, children }) {
  const { role, loading } = useStoreId()
  if (loading) return null
  if (!allow.includes(role)) return <Navigate to="/dashboard" replace />
  return children
}

export default function App() {
  const setUser = useAuthStore((s) => s.setUser)
  const theme   = useThemeStore((s) => s.theme)

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark")
  }, [theme])

  useEffect(() => {
    if (import.meta.env.VITE_APP_ENV === "dev" && !document.title.startsWith("[DEV]")) document.title = "[DEV] " + document.title
    startSessionLimit()
    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_e, session) => {
      setUser(session?.user ?? null)
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  return (
    <BrowserRouter>
      <AppToaster />
      <ConfirmHost />
      <Routes>
        <Route path="/login"    element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/accept-invite" element={<AcceptInvite />} />

        {/* Platform admin — its own login + dashboard, outside Layout
            entirely, guarded by adminAuthStore instead of authStore. */}
        <Route path="/admin/login" element={<AdminLogin />} />
        <Route path="/admin/dashboard" element={
          <AdminProtectedRoute>
            <AdminDashboard />
          </AdminProtectedRoute>
        } />

        <Route path="/" element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }>
          <Route index               element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard"    element={<ErrorBoundary><Dashboard /></ErrorBoundary>} />
          <Route path="pos"          element={<PermGate path="/pos"><ErrorBoundary><POS /></ErrorBoundary></PermGate>} />
          <Route path="inventory"    element={<PermGate path="/inventory"><ErrorBoundary><Inventory /></ErrorBoundary></PermGate>} />
          <Route path="customers"    element={<PermGate path="/customers"><ErrorBoundary><Customers /></ErrorBoundary></PermGate>} />
          <Route path="suppliers"    element={<PermGate path="/suppliers"><ErrorBoundary><Suppliers /></ErrorBoundary></PermGate>} />
          <Route path="sales"        element={<PermGate path="/sales"><ErrorBoundary><Sales /></ErrorBoundary></PermGate>} />
          <Route path="sales/create" element={<PermGate path="/sales/create"><ErrorBoundary><SalesCreate /></ErrorBoundary></PermGate>} />
          <Route path="payment-in"   element={<PermGate path="/payment-in"><PaymentIn /></PermGate>} />
          <Route path="purchase"     element={<PermGate path="/purchase"><ErrorBoundary><Purchase /></ErrorBoundary></PermGate>} />
          <Route path="purchase/create" element={<PermGate path="/purchase/create"><ErrorBoundary><PurchaseCreate /></ErrorBoundary></PermGate>} />
          <Route path="quotations"      element={<PermGate path="/quotations"><ErrorBoundary><Quotations /></ErrorBoundary></PermGate>} />
          <Route path="quotations/create" element={<PermGate path="/quotations/create"><ErrorBoundary><QuotationCreate /></ErrorBoundary></PermGate>} />
          <Route path="sales-return"    element={<PermGate path="/sales-return"><ErrorBoundary><SalesReturn /></ErrorBoundary></PermGate>} />
          <Route path="purchase-return" element={<PermGate path="/purchase-return"><ErrorBoundary><PurchaseReturn /></ErrorBoundary></PermGate>} />
          <Route path="orders"          element={<PermGate path="/orders"><ErrorBoundary><Orders /></ErrorBoundary></PermGate>} />
          <Route path="payment-out"     element={<PermGate path="/payment-out"><ErrorBoundary><PaymentOut /></ErrorBoundary></PermGate>} />

          {/* /pnl moved into Reports — redirect old links/bookmarks instead of a dead route */}
          <Route path="pnl" element={<Navigate to="/reports/profit-loss" replace />} />
          <Route path="reports" element={
            <PermGate path="/reports">
              <ErrorBoundary><Reports /></ErrorBoundary>
            </PermGate>
          } />
          <Route path="reports/:key" element={
            <PermGate path="/reports">
              <ErrorBoundary><ReportView /></ErrorBoundary>
            </PermGate>
          } />
          <Route path="manage-staff" element={
            <RoleGate allow={["owner"]}>
              <ErrorBoundary><ManageStaff /></ErrorBoundary>
            </RoleGate>
          } />
          <Route path="settings" element={
            <RoleGate allow={["owner"]}>
              <ErrorBoundary><Settings /></ErrorBoundary>
            </RoleGate>
          } />
          <Route path="settings/:tab" element={
            <RoleGate allow={["owner"]}>
              <ErrorBoundary><Settings /></ErrorBoundary>
            </RoleGate>
          } />
          <Route path="ai" element={
            <RoleGate allow={["owner"]}>
              <ErrorBoundary><AIDashboard /></ErrorBoundary>
            </RoleGate>
          } />
        </Route>
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  )
}