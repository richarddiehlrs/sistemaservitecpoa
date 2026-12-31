"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, ClipboardList, Home, Menu, User } from "lucide-react";
import { cn } from "@/lib/utils";

const ITENS = [
  { href: "/inicio", label: "Início", icon: Home, base: ["/inicio"] },
  { href: "/agenda", label: "Agenda", icon: CalendarDays, base: ["/agenda"] },
  { href: "/ordens", label: "Ordens", icon: ClipboardList, base: ["/ordens", "/campo/ordens"] },
  { href: "/clientes", label: "Clientes", icon: User, base: ["/clientes"] },
] as const;

const ITEM = "flex min-h-[56px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[13px]";

/** Menu fixo embaixo no celular, igual para todos os logins. "Mais" abre o menu completo. */
export function NavMobile({ onMais, maisAberto }: { onMais: () => void; maisAberto: boolean }) {
  const pathname = usePathname();
  const ativo = ITENS.find((i) => i.base.some((b) => pathname === b || pathname.startsWith(`${b}/`)))?.href;

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
      aria-label="Menu principal"
    >
      <div className="mx-auto flex max-w-lg px-1">
        {ITENS.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={ativo === href ? "page" : undefined}
            className={cn(ITEM, ativo === href ? "font-bold text-brand-700" : "font-medium text-slate-600")}
          >
            <Icon className="h-[22px] w-[22px]" />
            {label}
          </Link>
        ))}
        <button
          type="button"
          onClick={onMais}
          aria-expanded={maisAberto}
          className={cn(ITEM, ativo ? "font-medium text-slate-600" : "font-bold text-brand-700")}
        >
          <Menu className="h-[22px] w-[22px]" />
          Mais
        </button>
      </div>
    </nav>
  );
}
