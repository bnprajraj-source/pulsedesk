import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import type { UserRole } from "@pulsedesk/shared/types";
import { ThemeProvider } from "./context/ThemeContext";
import { ToastProvider } from "./context/ToastContext";
import { AuthProvider } from "./context/AuthContext";
import { RequireAuth, RequireRole } from "./routes/ProtectedRoute";
import AppLayout from "./layouts/AppLayout";
const Landing = lazy(() => import("./pages/Landing"));
const Login = lazy(() => import("./pages/auth/Login"));
const ResetPassword = lazy(() => import("./pages/auth/ResetPassword"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Tickets = lazy(() => import("./pages/Tickets"));
const TicketDetail = lazy(() => import("./pages/TicketDetail"));
const Monitoring = lazy(() => import("./pages/Monitoring"));
const Topology = lazy(() => import("./pages/Topology"));
const Incidents = lazy(() => import("./pages/incidents/Incidents"));
const IncidentDetail = lazy(() => import("./pages/incidents/IncidentDetail"));
const Analytics = lazy(() => import("./pages/analytics/Analytics"));
const Admin = lazy(() => import("./pages/admin/Admin"));
const Notifications = lazy(() => import("./pages/Notifications"));
const Profile = lazy(() => import("./pages/Profile"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Knowledge = lazy(() => import("./pages/knowledge/Knowledge"));
const Assets = lazy(() => import("./pages/assets/Assets"));
const Changes = lazy(() => import("./pages/changes/Changes"));
const PortalRequests = lazy(() => import("./pages/portal/PortalRequests"));
const StatusPage = lazy(() => import("./pages/StatusPage"));
const Portal = lazy(() => import("./pages/Portal"));
const MaintenanceWindows = lazy(() => import("./pages/maintenance/MaintenanceWindows"));

/** Staff roles that may see monitoring, incidents and analytics. */
const STAFF_ROLES: UserRole[] = ["ADMIN", "ENGINEER", "VIEWER"];

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <Suspense fallback={<div className="flex min-h-screen items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" /></div>}>
            <Routes>
            {/* ------------------------------------------------------ public */}
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<Login />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/status" element={<StatusPage />} />
            <Route path="/portal" element={<Portal />} />

            {/* --------------------------------------------- authenticated */}
            <Route
              element={
                <RequireAuth>
                  <AppLayout />
                </RequireAuth>
              }
            >
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/tickets" element={<Tickets />} />
              <Route path="/tickets/:id" element={<TicketDetail />} />
              <Route path="/knowledge" element={<Knowledge />} />
              <Route path="/changes" element={<Changes />} />
              <Route
                path="/assets"
                element={
                  <RequireRole roles={STAFF_ROLES}>
                    <Assets />
                  </RequireRole>
                }
              />
              <Route
                path="/portal-requests"
                element={
                  <RequireRole roles={STAFF_ROLES}>
                    <PortalRequests />
                  </RequireRole>
                }
              />
              <Route
                path="/monitoring"
                element={
                  <RequireRole roles={STAFF_ROLES}>
                    <Monitoring />
                  </RequireRole>
                }
              />
              <Route
                path="/topology"
                element={
                  <RequireRole roles={STAFF_ROLES}>
                    <Topology />
                  </RequireRole>
                }
              />
              <Route
                path="/incidents"
                element={
                  <RequireRole roles={STAFF_ROLES}>
                    <Incidents />
                  </RequireRole>
                }
              />
              <Route
                path="/incidents/:id"
                element={
                  <RequireRole roles={STAFF_ROLES}>
                    <IncidentDetail />
                  </RequireRole>
                }
              />
              <Route
                path="/analytics"
                element={
                  <RequireRole roles={STAFF_ROLES}>
                    <Analytics />
                  </RequireRole>
                }
              />
              <Route
                path="/admin"
                element={
                  <RequireRole roles={["ADMIN"]}>
                    <Admin />
                  </RequireRole>
                }
              />
              <Route
                path="/maintenance"
                element={
                  <RequireRole roles={["ADMIN"]}>
                    <MaintenanceWindows />
                  </RequireRole>
                }
              />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="*" element={<NotFound />} />
            </Route>
            </Routes>
          </Suspense>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
