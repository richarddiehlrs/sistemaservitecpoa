"use client";

import { useEffect, useMemo, useState } from "react";
import type { VisitaCampoDia } from "@/lib/visitas-dia";

type CacheAgenda = { savedAt: string; visitas: VisitaCampoDia[] };

const PREFIXO = "servitec-campo-agenda-";
const cacheKey = (userId: string, hoje: string) => `${PREFIXO}${userId}-${hoje}`;

/** Apaga as agendas guardadas no aparelho (ao sair). Não mexe nas despesas ainda não enviadas. */
export function limparAgendaOffline() {
  try {
    for (const chave of Object.keys(localStorage)) {
      if (chave.startsWith(PREFIXO)) localStorage.removeItem(chave);
    }
  } catch {
    /* modo privado */
  }
}

function lerCache(userId: string, hoje: string): CacheAgenda | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(cacheKey(userId, hoje));
    return raw ? (JSON.parse(raw) as CacheAgenda) : null;
  } catch {
    return null;
  }
}

/** Guarda a agenda do dia no aparelho e a mostra quando fica sem internet. */
export function useAgendaOffline(visitas: VisitaCampoDia[], hoje: string, userId: string) {
  const [online, setOnline] = useState(true);
  const [cache, setCache] = useState<CacheAgenda | null>(null);

  useEffect(() => {
    setOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    setCache(lerCache(userId, hoje));

    const onOnline = () => setOnline(true);
    const onOffline = () => {
      setOnline(false);
      setCache(lerCache(userId, hoje));
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [userId, hoje]);

  useEffect(() => {
    if (!visitas.length) return;
    const payload: CacheAgenda = { savedAt: new Date().toISOString(), visitas };
    try {
      localStorage.setItem(cacheKey(userId, hoje), JSON.stringify(payload));
    } catch {
      /* sem espaço ou modo privado */
    }
    setCache(payload);
  }, [visitas, userId, hoje]);

  const exibir = useMemo(() => {
    if (online) return visitas;
    return cache?.visitas?.length ? cache.visitas : visitas;
  }, [online, visitas, cache]);

  return { online, salvoEm: cache?.savedAt ?? null, exibir };
}
