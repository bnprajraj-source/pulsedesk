import { Route, Routes } from "react-router-dom";
import type { UserRole } from "@pulsedesk/shared/types";
import { ThemeProvider } from "./context/ThemeContext";
import { ToastProvider } from "./context/ToastContext";
import { AuthProvider } from "./context/AuthContext";
import { RequireAuth, RequireRole } from "./routes/ProtectedRoute";
import AppLayout from "./layouts/AppLayout";
import Landing from "./pages/Landing";
import Login from "./pages/auth/Login";
import ResetPassword from "./pages/auth/ResetPassword";
import Dashboard from "./pages/Dashboard";
import Tickets from "./pages/Tickets";
import TicketDetail from "./pages/TicketDetail";
import Monitoring from "./pages/Monitoring";
import Topology from "./pages/Topology";
import Incidents from "./pages/incidents/Incidents";
import IncidentDetail from "./pages/incidents/IncidentDetail";
import Analytics from "./pages/analytics/Analytics";
import Admin from "./pages/admin/Admin";
import Notifications from "./pages/Notifications";
import Profile from "./pages/Profile";
import NotFound from "./pages/NotFound";
import Knowledge from "./pages/knowledge/Knowledge";
import Assets from "./pages/assets/Assets";
import Changes from "./pages/changes/Changes";
import PortalRequests from "./pages/portal/PortalRequests";
import StatusPage from "./pages/StatusPage";
import Portal from "./pages/Portal";
import MaintenanceWindows from "./pages/maintenance/MaintenanceWindows";

/** Staff roles that may see monitoring, incidents and analytics. */
const STAFF_ROLES: UserRole[] = ["ADMIN", "ENGINEER", "VIEWER"];

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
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
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
