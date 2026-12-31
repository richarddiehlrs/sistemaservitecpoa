"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen, QrCode } from "lucide-react";
import { cn } from "@/lib/utils";
import { temPermissao, type Papel } from "@/lib/permissoes";
import { GlobalSearch } from "./global-search";
import { Notifications } from "./notifications";

export function Topbar({
  collapsed,
  onToggleSidebar,
  papel,
  userId,
  userNome,
}: {
  collapsed: boolean;
  onToggleSidebar: () => void;
  papel?: Papel;
  userId?: string;
  userNome?: string;
}) {
  const pathname = usePathname();
  // No celular, a lista e a tela da OS têm cabeçalho próprio
  const cabecalhoProprio = /^\/ordens(\/[0-9a-f-]{36})?$/.test(pathname);

  return (
    <header
      className={cn(
        "sticky top-0 z-30 h-16 shrink-0 items-center gap-2 bg-brand-700 px-3 sm:px-5 lg:flex lg:border-b lg:border-slate-200 lg:bg-white/80 lg:backdrop-blur",
        cabecalhoProprio ? "hidden" : "flex"
      )}
    >
      <button
        onClick={onToggleSidebar}
        className="hidden rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:inline-flex"
        title={collapsed ? "Expandir menu" : "Recolher menu"}
      >
        {collapsed ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
      </button>

      <GlobalSearch papel={papel} userId={userId} userNome={userNome} />

      <div className="ml-auto flex items-center gap-1">
        {papel && temPermissao(papel, "ordens") && (
          <Link
            href="/escanear"
            className="rounded-lg p-2.5 text-white lg:p-2 lg:text-slate-500 lg:hover:bg-slate-100 lg:hover:text-brand-600"
            title="Escanear QR da OS"
          >
            <QrCode className="h-5 w-5" />
          </Link>
        )}
        <Notifications papel={papel} userId={userId} userNome={userNome} />
      </div>
    </header>
  );
}
