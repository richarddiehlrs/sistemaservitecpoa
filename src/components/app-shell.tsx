"use client";

import { Suspense, useEffect, useState } from "react";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import { NavMobile } from "./nav-mobile";
import { AberturaApp } from "./abertura-app";
import { AtualizacaoTempoReal } from "./atualizacao-tempo-real";
import { ToastProvider } from "./toast";
import { RegisterSW } from "./register-sw";
import { RouteGuard } from "./route-guard";
import type { Papel } from "@/lib/permissoes";

export function AppShell({
  userEmail,
  role,
  userId,
  userNome,
  children,
}: {
  userEmail?: string | null;
  role?: string;
  userId?: string;
  userNome?: string;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && localStorage.getItem("sidebar-collapsed") === "1") {
      setCollapsed(true);
    }
  }, []);

  function toggleCollapsed() {
    setCollapsed((c) => {
      const novo = !c;
      if (typeof window !== "undefined") localStorage.setItem("sidebar-collapsed", novo ? "1" : "0");
      return novo;
    });
  }

  return (
    <ToastProvider>
      <RegisterSW />
      <AberturaApp />
      <Suspense fallback={null}>
        <RouteGuard role={(role as Papel) || "tecnico"} />
      </Suspense>
      <div className="flex h-[100dvh] overflow-hidden bg-[#f6f8fb]">
        {/* Sidebar desktop */}
        <div className="hidden lg:block">
          <Sidebar userEmail={userEmail} role={role} collapsed={collapsed} />
        </div>

        {/* Drawer mobile */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm animate-fade-in" onClick={() => setMobileOpen(false)} />
            <div className="absolute left-0 top-0 h-full">
              <Sidebar userEmail={userEmail} role={role} onNavigate={() => setMobileOpen(false)} />
            </div>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar
            collapsed={collapsed}
            onToggleSidebar={toggleCollapsed}
            papel={(role as Papel) || "tecnico"}
            userId={userId}
            userNome={userNome}
          />
          <main className="flex-1 overflow-y-auto">
            <div
              className="mx-auto max-w-7xl animate-fade-in-up p-4 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:p-6 sm:pb-[calc(6rem+env(safe-area-inset-bottom))] lg:p-8 lg:pb-8"
            >
              {children}
            </div>
          </main>
          <NavMobile onMais={() => setMobileOpen(true)} maisAberto={mobileOpen} />
          <AtualizacaoTempoReal />
        </div>
      </div>
    </ToastProvider>
  );
}
