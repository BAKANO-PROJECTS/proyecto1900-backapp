import { IRaffle } from "../models/raffle.model";
import { IOrder } from "../models/order.model";
import { formatTicket } from "./ticket.service";
import { BuyerPlain } from "./buyer.service";
import { env } from "../config/env";
import { saleLimits } from "../config/sales";

type WithId<T> = T & { _id: unknown };

export function isPayphoneConfigured(): boolean {
  return Boolean(env.PAYPHONE_TOKEN && env.PAYPHONE_STORE_ID);
}

/** Lo que ve cualquier visitante. Nada de datos personales salvo el nombre enmascarado del ganador. */
export function publicRaffle(r: WithId<IRaffle>, soldTickets: number) {
  const limits = saleLimits(r);
  return {
    id: String(r._id),
    slug: r.slug,
    title: r.title,
    subtitle: r.subtitle,
    prize: r.prize,
    ticketPrice: r.ticketPrice,
    totalTickets: r.totalTickets,
    soldTickets,
    soldPercent: Math.min(100, Math.floor((soldTickets / r.totalTickets) * 100)),
    minPerOrder: limits.min,
    maxPerOrder: limits.max,
    packs: limits.packs,
    drawAt: r.drawAt,
    status: r.status,
    rules: r.rules,
    // Solo se publica mientras está activa y no ha vencido.
    promo:
      r.promo?.active && r.promo.endsAt && new Date(r.promo.endsAt).getTime() > Date.now()
        ? { title: r.promo.title, text: r.promo.text, endsAt: r.promo.endsAt }
        : null,
    paymentMethods: {
      payphone: r.paymentMethods.payphone && isPayphoneConfigured(),
      transfer: r.paymentMethods.transfer && r.bankAccounts.length > 0,
    },
    bankAccounts: r.paymentMethods.transfer ? r.bankAccounts : [],
    winners: r.winners.map((w) => ({
      prize: w.prize,
      ticket: formatTicket(w.number, r.totalTickets),
      buyerName: w.buyerName,
      city: w.city,
      drawnAt: w.drawnAt,
    })),
  };
}

export function adminRaffle(r: WithId<IRaffle>, soldTickets: number, reservedTickets: number) {
  return {
    ...publicRaffle(r, soldTickets),
    // El admin ve lo configurado, no lo filtrado por credenciales.
    paymentMethods: r.paymentMethods,
    bankAccounts: r.bankAccounts,
    promo: r.promo ?? { active: false, title: "", text: "", endsAt: null },
    payphoneConfigured: isPayphoneConfigured(),
    reservedTickets,
    createdAt: r.createdAt,
  };
}

type OrderWithRaffle = WithId<IOrder> & { raffle: WithId<IRaffle> };

export function publicOrder(o: OrderWithRaffle, accessKey?: string) {
  return {
    code: o.code,
    ...(accessKey ? { accessKey } : {}),
    status: o.status,
    method: o.method,
    quantity: o.quantity,
    total: o.total,
    raffle: { id: String(o.raffle._id), title: o.raffle.title, slug: o.raffle.slug, drawAt: o.raffle.drawAt },
    tickets: o.numbers.map((n) => formatTicket(n, o.raffle.totalTickets)),
    expiresAt: o.status === "pending" ? o.expiresAt : null,
    receiptUploaded: Boolean(o.receipt),
    rejectReason: o.rejectReason,
    createdAt: o.createdAt,
  };
}

export function adminOrder(o: OrderWithRaffle, buyer: BuyerPlain) {
  const pp = (o.payphone ?? {}) as Record<string, any>;
  return {
    ...publicOrder(o),
    id: String(o._id),
    buyer,
    payphone: o.payphone
      ? {
          transactionId: String(pp.transactionId ?? ""),
          authorizationCode: String(pp.authorizationCode ?? ""),
          cardBrand: String(pp.cardBrand ?? ""),
          lastDigits: String(pp.lastDigits ?? ""),
        }
      : null,
    reviewedAt: o.reviewedAt,
  };
}
