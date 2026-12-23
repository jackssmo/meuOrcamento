import "./mobile.css";
import {useSnapshots} from "../../hooks/usePersonal";
import { useDesktop } from "../../hooks/useDesktop";
import { DesktopHeader, DesktopSidebar } from "./DesktopShell";
import { useState, useEffect, type ReactNode } from "react";
import { Outlet } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { BottomTabBar } from "./BottomTabBar";
import { TopHeader } from "./TopHeader";
import { GlobalTransactionModal } from "../transaction/GlobalTransactionModal";

export function AppLayout({ children }: { children?: ReactNode }) {
  const desktop = useDesktop();
  const copies=useSnapshots();
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    return localStorage.getItem("sidebar_collapsed") === "true";
  });

  useEffect(() => {
    function handleStorage(e: StorageEvent) {
      if (e.key === "sidebar_collapsed") {
        setIsSidebarCollapsed(e.newValue === "true");
      }
    }
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  function toggleSidebar() {
    localStorage.setItem("sidebar_collapsed", String(!isSidebarCollapsed));
    setIsSidebarCollapsed(!isSidebarCollapsed);
  }

  return (
    <div className={desktop
      ? "desk-shell" + (isSidebarCollapsed ? " is-collapsed" : "")
      : "mobile-shell min-h-screen bg-[#fbf9f4] text-[#1b2920] flex"}>
      {desktop ? <DesktopSidebar collapsed={isSidebarCollapsed} toggle={toggleSidebar} /> : <Sidebar isCollapsed={isSidebarCollapsed} toggle={toggleSidebar} />}

      <div className={desktop ? "desk-content" :
        "flex-1 flex flex-col min-w-0 transition-all duration-200 " + (isSidebarCollapsed ? "md:ml-20" : "md:ml-64")}>
        {desktop ? <DesktopHeader /> : <TopHeader />}
        <main className={desktop ? undefined : "flex-1 px-4 sm:px-6 md:px-8 py-6 max-w-7xl w-full mx-auto pb-28 md:pb-12 animate-in fade-in duration-150"}>
          {copies.isError && <p role="alert">Backup automático indisponível. Confira a conexão e as migrações.</p>}
          {children || <Outlet />}
        </main>
      </div>

      {/* Bottom Tab Bar Mobile */}
      {!desktop && <BottomTabBar />}

      {/* Modal Global de Transação (aberto de qualquer tela) */}
      <GlobalTransactionModal />
    </div>
  );
}
