import { useState } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createFinancialClient } from "../services/financialCache";
import { FinancialProvider } from "../contexts/FinancialContext";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";

export function ProtectedRoute() {
  const location = useLocation();
  const { user } = useAuth();

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <FinancialSession key={user.id + ":" + (user.cycle_day ?? 1)} />;
}

function FinancialSession() {
  const [client] = useState(createFinancialClient);
  return (
    <QueryClientProvider client={client}>
      <FinancialProvider><Outlet /></FinancialProvider>
    </QueryClientProvider>
  );
}
