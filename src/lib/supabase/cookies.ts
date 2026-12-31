import type { CookieMethodsServer } from "@supabase/ssr";

export type CookiesParaGravar = Parameters<NonNullable<CookieMethodsServer["setAll"]>>[0];
