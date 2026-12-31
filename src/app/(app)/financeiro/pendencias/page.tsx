import { redirect } from "next/navigation";

/** Endereço antigo: as pendências agora são o filtro "Em aberto" dos lançamentos. */
export default function PendenciasPage() {
  redirect("/financeiro/lancamentos?ver=aberto");
}
