import { useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeftRight, ChevronLeft, ChevronRight, CreditCard, Landmark, LayoutDashboard,
  Calendar, Bell, ListChecks, Clock, TrendingUp, PieChart, LogOut, Plus, Search, SlidersHorizontal, Tags, Target, Wallet,
} from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { useFinancial } from "../../hooks/useFinancial";
import { PeriodSelector } from "../ui/PeriodSelector";
import "./desktop.css";

const sections = [
  { label: "Finanças", links: [
    { to: "/dashboard", label: "Visão geral", icon: LayoutDashboard },
    { to: "/transactions", label: "Transações", icon: ArrowLeftRight },
    { to: "/reports", label: "Relatórios", icon: PieChart },
    { to: "/settings?tab=accounts", label: "Contas", icon: Landmark },
  ] },
  { label: "Planejamento", links: [
    { to: "/personal", label: "Meu planejamento", icon: Wallet },
    { to: "/planning?tab=calendar", label: "Calendário", icon: Calendar },
    { to: "/planning?tab=forecast", label: "Previsão financeira", icon: TrendingUp },
    { to: "/planning?tab=budgets", label: "Orçamentos", icon: Wallet },
    { to: "/planning", label: "Cartões e faturas", icon: CreditCard },
    { to: "/planning?tab=recurrences", label: "Recorrências", icon: Clock },
    { to: "/planning?tab=goals", label: "Metas", icon: Target },
  ] },
  { label: "Configurações", links: [
    { to: "/settings?tab=categories", label: "Categorias", icon: Tags },
    { to: "/settings?tab=preferences", label: "Preferências", icon: Calendar },
    { to: "/settings", label: "Conta e ajustes", icon: SlidersHorizontal },
  ] },
];

function useSection() {
  const { pathname, search } = useLocation();
  const tab = new URLSearchParams(search).get("tab");
  const links = sections.flatMap(section => section.links);
  return links.find(link => link.to === pathname + "?tab=" + tab)
    ?? links.find(link => link.to === pathname);
}

export function DesktopSidebar({ collapsed, toggle }: { collapsed: boolean; toggle: () => void }) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const active = useSection();
  const toggleLabel = collapsed ? "Expandir menu" : "Recolher menu";

  useEffect(() => {
    function search(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k"
          && !document.querySelector('[role="dialog"], .fixed.inset-0')) {
        event.preventDefault();
        navigate("/transactions?search");
      }
    }
    window.addEventListener("keydown", search);
    return () => window.removeEventListener("keydown", search);
  }, [navigate]);

  return (
    <aside className="desk-nav" aria-label="Menu lateral">
      <div className="desk-brand">
        <Link to="/dashboard" aria-label="Meu Orçamento">
          <span><Wallet size={20} /></span>
          {!collapsed && "Meu Orçamento"}
        </Link>
        <button onClick={toggle} aria-label={toggleLabel} title={toggleLabel} aria-expanded={!collapsed}>
          {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
      </div>
      <nav aria-label="Navegação principal">
        <Link className="desk-search" to="/transactions?search" title="Buscar transações (Ctrl+K)" aria-label="Buscar transações">
          <Search size={17} />
          {!collapsed && <>Buscar transações<kbd>Ctrl K</kbd></>}
        </Link>
        {sections.map(section => (
          <section key={section.label}>
            {!collapsed && <h2>{section.label}</h2>}
            {section.links.map(({ to, icon: Icon, label }) => (
              <Link key={to} to={to} title={label} aria-label={label}
                aria-current={active?.to === to ? "page" : undefined}>
                <Icon size={18} strokeWidth={1.8} />
                {!collapsed && label}
              </Link>
            ))}
          </section>
        ))}
      </nav>
      <footer>
        <Link to="/settings" title="Meu perfil">
          <span>{user?.name?.charAt(0).toUpperCase() || "U"}</span>
          {!collapsed && <div><strong>{user?.name || "Usuário"}</strong><small>{user?.email}</small></div>}
        </Link>
        <button onClick={signOut} aria-label="Sair da conta" title="Sair da conta"><LogOut size={17} /></button>
      </footer>
    </aside>
  );
}

export function DesktopHeader() {
  const active = useSection();
  const { user } = useAuth();
  const { openNewTransaction, periodLabel, budgetLabel } = useFinancial();
  const home = active?.to === "/dashboard";
  const section = sections.find(group => group.links.some(link => link.to === active?.to));
  const showPeriod = ["/dashboard", "/transactions", "/planning", "/planning?tab=budgets",
    "/planning?tab=calendar", "/settings?tab=accounts"].includes(active?.to ?? "");
  return (
    <header className="desk-header">
      <div>
        <p>{home ? "Olá, " + (user?.name?.trim().split(" ")[0] || "Usuário") : section?.label}</p>
        <h1>{home ? periodLabel : active?.label}</h1>
        {budgetLabel && (home || active?.to === "/transactions") && (
          <Link to="/settings?tab=preferences" className="text-xs font-semibold text-[#236344] hover:underline">{budgetLabel}</Link>
        )}
      </div>
      <div className="desk-actions">
        <Link to="/transactions?tools=notices" aria-label="Central de notificações" title="Central de notificações" className="rounded-xl border border-[#e8e1d5] bg-white p-2.5 text-[#236344]"><Bell size={17} /></Link>
        {active?.to === "/personal" && (
          <Link to="/transactions?tools=import" className="flex items-center gap-2 rounded-xl border border-[#e8e1d5] bg-white px-3 py-2 text-sm font-semibold text-[#236344]">
            <ListChecks size={16} /> Conferir extrato
          </Link>
        )}
        {showPeriod && <PeriodSelector calendar={active?.to === "/planning?tab=calendar"} />}
        <button className="btn-primary" onClick={() => openNewTransaction("expense")}>
          <Plus size={16} /> Nova transação
        </button>
      </div>
    </header>
  );
}
