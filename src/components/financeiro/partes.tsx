import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

export const CARTAO = "rounded-2xl border border-slate-200 bg-white p-[18px]";

/** Faixa azul do topo: título, período e o número principal. O conteúdo da tela sobe 48px sobre ela. */
export function Cabecalho({
  titulo,
  periodo,
  anterior,
  proximo,
  unidade = "Mês",
  voltar,
  children,
}: {
  titulo: string;
  periodo: string;
  anterior: string;
  proximo: string;
  unidade?: "Mês" | "Ano";
  voltar?: { href: string; rotulo: string };
  children?: React.ReactNode;
}) {
  const seta = "flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 text-white";
  return (
    <header className="-mx-4 -mt-4 flex flex-col gap-4 bg-brand-700 px-5 pb-[68px] pt-4 text-white sm:-mx-6 sm:-mt-6 lg:mx-0 lg:mt-0 lg:rounded-2xl lg:pt-6">
      {voltar && (
        <Link href={voltar.href} className="-mb-3 flex min-h-[44px] items-center gap-1 self-start text-base">
          <ChevronLeft className="h-5 w-5" aria-hidden /> {voltar.rotulo}
        </Link>
      )}
      <h1 className="text-[22px] font-bold leading-tight">{titulo}</h1>
      <div className="flex items-center justify-between">
        <Link href={anterior} className={seta} aria-label={`${unidade} anterior`}>
          <ChevronLeft className="h-5 w-5" aria-hidden />
        </Link>
        <span className="text-[17px] font-semibold">{periodo}</span>
        <Link href={proximo} className={seta} aria-label={`Próximo ${unidade.toLowerCase()}`}>
          <ChevronRight className="h-5 w-5" aria-hidden />
        </Link>
      </div>
      {children}
    </header>
  );
}

export function NumeroPrincipal({ rotulo, valor, detalhe }: { rotulo: string; valor: string; detalhe?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[15px]">{rotulo}</p>
      <p className="mt-1 text-[clamp(28px,9vw,40px)] font-extrabold leading-[1.1] tracking-tight">{valor}</p>
      {detalhe && <p className="mt-1 text-[15px]">{detalhe}</p>}
    </div>
  );
}

/** Linha de lista de 56px; com `href`, a linha inteira abre a tela. */
export function Linha({
  titulo,
  detalhe,
  valor,
  cor = "text-slate-900",
  href,
}: {
  titulo: string;
  detalhe?: string | null;
  valor?: string;
  cor?: string;
  href?: string;
}) {
  const classe = "flex min-h-[56px] items-center gap-2.5 border-b border-slate-100 py-2 text-slate-900 last:border-0";
  const miolo = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block break-words text-base font-medium leading-snug">{titulo}</span>
        {detalhe && <span className="mt-0.5 block text-sm text-slate-500">{detalhe}</span>}
      </span>
      {valor && <span className={`shrink-0 text-base font-bold tabular-nums ${cor}`}>{valor}</span>}
      {href && !valor && <ChevronRight className="h-[18px] w-[18px] shrink-0 text-slate-500" aria-hidden />}
    </>
  );
  return href ? (
    <Link href={href} className={classe}>
      {miolo}
    </Link>
  ) : (
    <div className={classe}>{miolo}</div>
  );
}

/** Linha de conta: nome à esquerda, valor à direita. */
export function Conta({ rotulo, valor, forte, cor = "" }: { rotulo: string; valor: string; forte?: boolean; cor?: string }) {
  return (
    <div className={`flex min-h-[40px] items-center justify-between gap-3 text-base ${forte ? "font-bold" : ""}`}>
      <dt>{rotulo}</dt>
      <dd className={`shrink-0 tabular-nums ${cor}`}>{valor}</dd>
    </div>
  );
}
