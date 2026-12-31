import { MapPin, MessageCircle, Phone } from "lucide-react";
import { linkRotaCoordenadas, linkRotaEndereco } from "@/lib/geo";
import { formatHora, formatTelefone } from "@/lib/format";
import { assinatura, mensagemWhatsAppCliente, saudacao } from "@/lib/mensagens-cliente";
import { linkWhatsApp, telefoneComDDI } from "@/lib/whatsapp";
import { TURNO_LABEL } from "@/lib/turnos";
import { EMPRESA } from "@/lib/utils";

type Props = {
  telefone?: string | null;
  endereco?: string | null;
  checkinLat?: number | null;
  checkinLng?: number | null;
  clienteNome?: string | null;
  tecnicoNome?: string | null;
  turno?: string | null;
  horaInicio?: string | null;
  osNumero?: number | null;
};

function textoPeriodoVisita(p: Props): string {
  if (p.turno && TURNO_LABEL[p.turno]) return TURNO_LABEL[p.turno].toLowerCase();
  if (p.horaInicio) return formatHora(p.horaInicio);
  return "hoje";
}

function mensagemVisitaCampo(p: Props): string {
  if (p.osNumero == null) {
    return [
      `${saudacao(p.clienteNome)} Tudo bem?`,
      `Aqui é ${p.tecnicoNome ? `*${p.tecnicoNome}*, técnico` : "o técnico"} da *${EMPRESA.nome}*. ` +
        `Estou *a caminho* para o atendimento agendado para ${textoPeriodoVisita(p)}.`,
      "Se houver algum imprevisto, por favor me avise por aqui.",
      assinatura(EMPRESA.nome, EMPRESA.telefone),
    ].join("\n\n");
  }
  return mensagemWhatsAppCliente("tecnico_caminho", {
    empresa: EMPRESA.nome,
    empresaTelefone: EMPRESA.telefone,
    cliente: p.clienteNome,
    numero: p.osNumero,
    turno: p.turno,
    horaInicio: p.horaInicio,
    tecnico: p.tecnicoNome,
  });
}

export function CampoVisitaAcoes(props: Props) {
  const { telefone, endereco, checkinLat, checkinLng } = props;

  const rotaHref = endereco?.trim()
    ? linkRotaEndereco(endereco.trim())
    : checkinLat != null && checkinLng != null
      ? linkRotaCoordenadas(checkinLat, checkinLng)
      : null;

  const ddi = telefoneComDDI(telefone);
  const telHref = ddi ? `tel:+${ddi}` : null;
  const waHref = ddi ? linkWhatsApp(telefone, mensagemVisitaCampo(props)) : null;

  if (!rotaHref && !telHref && !waHref) return null;

  const btn =
    "inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition hover:shadow-sm";

  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {rotaHref && (
        <a
          href={rotaHref}
          target="_blank"
          rel="noopener noreferrer"
          className={`${btn} border-brand-200 bg-brand-50 text-brand-800 hover:bg-brand-100`}
        >
          <MapPin className="h-3.5 w-3.5" />
          Waze
        </a>
      )}
      {telHref && (
        <a
          href={telHref}
          className={`${btn} border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}
        >
          <Phone className="h-3.5 w-3.5" />
          {formatTelefone(telefone) || "Ligar"}
        </a>
      )}
      {waHref && (
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          className={`${btn} border-green-200 bg-green-50 text-green-800 hover:bg-green-100`}
        >
          <MessageCircle className="h-3.5 w-3.5" />
          WhatsApp
        </a>
      )}
    </div>
  );
}
