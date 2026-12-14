import crypto from "crypto";
import { Types } from "mongoose";
import { Ticket, TicketStatus } from "../models/ticket.model";
import { Order } from "../models/order.model";
import { CustomError } from "../errors/customError.error";

/** 10000 boletos → números 0000-9999. */
export function formatTicket(n: number, totalTickets: number): string {
  return String(n).padStart(String(Math.max(totalTickets - 1, 0)).length, "0");
}

/**
 * Libera las reservas vencidas: la orden pasa a "expired" y sus boletos vuelven
 * a estar libres. Se llama antes de asignar números y desde el cron, así no
 * depende de que el cron corra a tiempo.
 */
export async function releaseExpired(raffleId?: Types.ObjectId | string): Promise<number> {
  const filter: Record<string, unknown> = { status: "pending", expiresAt: { $lt: new Date() } };
  if (raffleId) filter.raffle = raffleId;
  const expired = await Order.find(filter).select("_id").lean<{ _id: Types.ObjectId }[]>();
  if (!expired.length) return 0;
  const ids = expired.map((o) => o._id);
  await Ticket.deleteMany({ order: { $in: ids }, status: "reserved" });
  await Order.updateMany({ _id: { $in: ids }, status: "pending" }, { status: "expired", numbers: [] });
  return ids.length;
}

export async function countTaken(raffleId: Types.ObjectId | string, status?: TicketStatus): Promise<number> {
  return Ticket.countDocuments(status ? { raffle: raffleId, status } : { raffle: raffleId });
}

/** Elige `count` números libres al azar entre 0 y total-1. */
function pickFree(total: number, taken: Set<number>, count: number): number[] {
  const free = total - taken.size;
  if (free < count) return [];
  const picked = new Set<number>();
  // Con pocos libres, el muestreo por rechazo se vuelve lento: se sortea sobre la lista de libres.
  if (free < total * 0.3) {
    const pool: number[] = [];
    for (let n = 0; n < total; n++) if (!taken.has(n)) pool.push(n);
    for (let i = 0; i < count; i++) {
      const j = i + crypto.randomInt(pool.length - i);
      [pool[i], pool[j]] = [pool[j], pool[i]];
      picked.add(pool[i]);
    }
    return [...picked];
  }
  while (picked.size < count) {
    const n = crypto.randomInt(total);
    if (!taken.has(n)) picked.add(n);
  }
  return [...picked];
}

/**
 * Asigna números al azar a una orden. Si otro comprador toma el mismo número
 * en paralelo, el índice único rechaza ese insert y se vuelve a sortear solo
 * lo que faltó.
 */
export async function allocate(
  raffle: { _id: Types.ObjectId; totalTickets: number },
  orderId: Types.ObjectId,
  quantity: number,
  status: TicketStatus,
): Promise<number[]> {
  await releaseExpired(raffle._id);
  let assigned: number[] = await Ticket.distinct("number", { order: orderId });
  const target = assigned.length + quantity;
  for (let attempt = 0; attempt < 5 && assigned.length < target; attempt++) {
    const taken = new Set<number>(await Ticket.distinct("number", { raffle: raffle._id }));
    const candidates = pickFree(raffle.totalTickets, taken, target - assigned.length);
    if (!candidates.length) break;
    const docs = candidates.map((number) => ({ raffle: raffle._id, number, order: orderId, status }));
    try {
      await Ticket.insertMany(docs, { ordered: false });
    } catch (error: any) {
      // Duplicados por una compra simultánea: se reintenta con lo que faltó.
      if (error?.code !== 11000 && !error?.writeErrors?.length) throw error;
    }
    assigned = await Ticket.distinct("number", { order: orderId });
  }
  if (assigned.length < target) {
    await Ticket.deleteMany({ order: orderId, status: "reserved" });
    const free = raffle.totalTickets - (await countTaken(raffle._id));
    throw new CustomError(
      free > 0 ? `Solo quedan ${free} boletos disponibles` : "Los boletos de este sorteo se agotaron",
      409,
    );
  }
  return assigned.sort((a, b) => a - b);
}

/** Pasa los boletos de una orden a vendidos; si su reserva ya se liberó, asigna nuevos. */
export async function confirmTickets(
  raffle: { _id: Types.ObjectId; totalTickets: number },
  orderId: Types.ObjectId,
  quantity: number,
): Promise<number[]> {
  await Ticket.updateMany({ order: orderId }, { status: "sold" });
  const current: number[] = await Ticket.distinct("number", { order: orderId });
  if (current.length >= quantity) return current.sort((a, b) => a - b);
  return allocate(raffle, orderId, quantity - current.length, "sold");
}

export async function releaseOrder(orderId: Types.ObjectId): Promise<void> {
  await Ticket.deleteMany({ order: orderId });
}
