"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

const CHAVE = "servitec-app-aberto";

/**
 * O atalho instalado no iPhone guarda o endereço antigo (/campo) para sempre.
 * Ao abrir o app por ele, vai para a tela inicial nova, uma vez por abertura.
 */
export function AberturaApp() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    try {
      if (sessionStorage.getItem(CHAVE)) return;
      sessionStorage.setItem(CHAVE, "1");
    } catch {
      return;
    }
    const instalado =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (instalado && pathname === "/campo" && !window.location.search) router.replace("/inicio");
    // Só na abertura do app
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}
