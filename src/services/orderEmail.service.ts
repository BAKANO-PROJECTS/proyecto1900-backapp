import { env } from "../config/env";
import { layout, sendEmail } from "./email.service";

export interface MailOrder {
  code: string;
  raffleTitle: string;
  tickets: string[];
  total: number;
  drawAt: Date | null;
}

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function ticketsHtml(tickets: string[]) {
  return tickets
    .map(
      (t) =>
        `<span style="display:inline-block;margin:4px;padding:8px 12px;border-radius:10px;background:#e9f1ec;color:#076b2c;font-weight:bold;font-size:18px;letter-spacing:1px">${t}</span>`,
    )
    .join("");
}

function drawLine(drawAt: Date | null) {
  if (!drawAt) return "";
  const when = new Intl.DateTimeFormat("es-EC", {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: "America/Guayaquil",
  }).format(drawAt);
  const site = env.FRONTEND_URL.replace(/^https?:\/\//, "");
  return `<p>El sorteo es el <strong>${when}</strong> y lo puedes seguir en vivo en <a href="${env.FRONTEND_URL}">${site}</a>.</p>`;
}

export function sendReserved(to: string, name: string, o: MailOrder, orderUrl: string, hours: number) {
  const body = `
    <p>Hola ${esc(name)}, apartamos estos números para ti en <strong>${esc(o.raffleTitle)}</strong>:</p>
    <p>${ticketsHtml(o.tickets)}</p>
    <p>Total a transferir: <strong>${money(o.total)}</strong>. Tienes ${hours} horas para subir tu comprobante:</p>
    <p><a href="${orderUrl}" style="display:inline-block;background:#0a8f3c;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:bold">Subir comprobante</a></p>
    <p style="color:#6b7a71;font-size:13px">Orden ${o.code}. Guarda este correo: el enlace es personal.</p>`;
  return sendEmail(to, `Tus números están apartados · Orden ${o.code}`, layout("¡Números apartados!", body));
}

export function sendPaid(to: string, name: string, o: MailOrder) {
  const body = `
    <p>Hola ${esc(name)}, tu pago está confirmado. Estos son tus boletos para <strong>${esc(o.raffleTitle)}</strong>:</p>
    <p>${ticketsHtml(o.tickets)}</p>
    <p>Total pagado: <strong>${money(o.total)}</strong> · Orden ${o.code}</p>
    ${drawLine(o.drawAt)}
    <p>¡La suerte te está buscando!</p>`;
  return sendEmail(to, `¡Ya estás participando! Orden ${o.code}`, layout("Pago confirmado", body));
}

export function sendRejected(to: string, name: string, o: MailOrder, reason: string) {
  const body = `
    <p>Hola ${esc(name)}, no pudimos confirmar el pago de tu orden <strong>${o.code}</strong>.</p>
    <p>Motivo: ${esc(reason)}</p>
    <p>Si crees que es un error, escríbenos por WhatsApp con tu número de orden.</p>`;
  return sendEmail(to, `No pudimos confirmar tu pago · Orden ${o.code}`, layout("Pago no confirmado", body));
}
