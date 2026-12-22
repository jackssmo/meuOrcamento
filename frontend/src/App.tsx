import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate, Outlet } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import { AuthProvider } from "./contexts/AuthContext";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AppLayout } from "./components/layout/AppLayout";

// Páginas
import { Login } from "./pages/Login";
import { Register } from "./pages/Register";
import { Dashboard } from "./pages/Dashboard";
import { Transactions } from "./pages/Transactions";
import { Planning } from "./pages/Planning";

const Personal = lazy(()=>import("./pages/Personal"));
const Reports = lazy(() => import("./pages/Reports"));
const Settings = lazy(() => import("./pages/Settings").then(({ Settings }) => ({ default: Settings })));

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Toaster
          position="bottom-right"
          toastOptions={{
            style: {
              background: "#152e22",
              color: "#fbf9f4",
              border: "1px solid #1f3d30",
              borderRadius: "12px",
              fontSize: "13px",
              fontWeight: 600,
            },
            success: {
              iconTheme: {
                primary: "#5bc48a",
                secondary: "#152e22",
              },
            },
            error: {
              iconTheme: {
                primary: "#b33a3a",
                secondary: "#fdf4f4",
              },
            },
          }}
        />

        <Routes>
          {/* Rotas Públicas */}
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />

          {/* Rotas Autenticadas com Shell de Layout Global */}
          <Route element={<ProtectedRoute />}>
            <Route
              element={
                <AppLayout>
                  <Outlet />
                </AppLayout>
              }
            >
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/personal" element={<Suspense fallback={<p>Carregando planejamento…</p>}><Personal /></Suspense>} />
              <Route path="/reports" element={
                <Suspense fallback={<p role="status">Carregando relatórios…</p>}><Reports /></Suspense>
              } />
              <Route path="/transactions" element={<Transactions />} />
              <Route path="/budgets" element={<Navigate to="/planning?tab=budgets" replace />} />
              <Route path="/planning" element={<Planning />} />
              <Route path="/settings" element={
                <Suspense fallback={<p role="status">Carregando ajustes…</p>}>
                  <Settings />
                </Suspense>
              } />
              <Route path="/profile" element={<Navigate to="/settings" replace />} />
            </Route>
          </Route>

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
