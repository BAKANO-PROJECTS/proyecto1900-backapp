import { Types } from "mongoose";
import { Order, ORDER_STATUSES, PAYMENT_METHODS } from "../models/order.model";
import { Buyer } from "../models/buyer.model";
import { CustomError } from "../errors/customError.error";
import { parseBuyer, toInt } from "../utils/validate";
import { blindIndex } from "../utils/pii";
import { findRaffleOr404 } from "./raffle.service";
import { decryptBuyer, upsertBuyer } from "./buyer.service";
import { allocate, releaseExpired } from "./ticket.service";
import { adminOrder } from "./serializers";
import { privateUrl } from "./cloudinary.service";
import { markPaid, rejectOrder } from "./orderPayment.service";
import { newAccessKey, newOrderCode } from "./order.service";

const PAGE_SIZE = 20;
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function toAdmin(order: any) {
  const buyer = await Buyer.findById(order.buyer).lean<any>();
  return adminOrder(order, buyer ? decryptBuyer(buyer) : ({} as any));
}

/** Busca compradores por nombre, o por cédula/correo exactos (índice ciego). */
export async function buyerIdsFor(q: string): Promise<Types.ObjectId[]> {
  const hash = blindIndex(q.replace(/[\s-]/g, ""));
  const buyers = await Buyer.find({
    $or: [
      { name: { $regex: escapeRegex(q), $options: "i" } },
      { documentHash: hash },
      { emailHash: blindIndex(q) },
    ],
  })
    .select("_id")
    .limit(200)
    .lean<{ _id: Types.ObjectId }[]>();
  return buyers.map((b) => b._id);
}

export async function list(query: any) {
  await releaseExpired();
  const filter: Record<string, unknown> = {};
  if (query.raffle && Types.ObjectId.isValid(query.raffle)) filter.raffle = query.raffle;
  if (ORDER_STATUSES.includes(query.status)) filter.status = query.status;
  if (PAYMENT_METHODS.includes(query.method)) filter.method = query.method;
  const q = String(query.q ?? "").trim();
  if (q) {
    filter.$or = /^P19-/i.test(q)
      ? [{ code: q.toUpperCase() }]
      : [{ buyer: { $in: await buyerIdsFor(q) } }, { code: q.toUpperCase() }];
  }
  const page = Math.max(1, Number(query.page) || 1);
  const [orders, total] = await Promise.all([
    Order.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE)
      .populate("raffle")
      .lean<any[]>(),
    Order.countDocuments(filter),
  ]);
  return { items: await Promise.all(orders.map(toAdmin)), total, page, pages: Math.ceil(total / PAGE_SIZE) };
}

async function loadOr404(id: string) {
  if (!Types.ObjectId.isValid(id)) throw new CustomError("Orden no encontrada", 404);
  const order = await Order.findById(id).populate("raffle");
  if (!order) throw new CustomError("Orden no encontrada", 404);
  return order;
}

export async function receiptUrl(id: string) {
  const order = await loadOr404(id);
  if (!order.receipt) throw new CustomError("Esta orden no tiene comprobante", 404);
  const { publicId, resourceType, format } = order.receipt;
  return { url: privateUrl(publicId, resourceType, format) };
}

export async function approve(id: string) {
  const order = await loadOr404(id);
  if (order.status === "paid") return toAdmin(order.toObject());
  if (!["pending", "review", "expired"].includes(order.status)) {
    throw new CustomError("Solo se aprueban órdenes pendientes o en revisión", 409);
  }
  // Una orden vencida se puede aprobar si el pago llegó tarde: se le asignan números nuevos si hace falta.
  await markPaid(order, { reviewedAt: new Date() });
  return toAdmin((await loadOr404(id)).toObject());
}

export async function reject(id: string, reason: unknown) {
  const order = await loadOr404(id);
  if (!["pending", "review"].includes(order.status)) {
    throw new CustomError("Solo se rechazan órdenes pendientes o en revisión", 409);
  }
  const text = String(reason ?? "").trim().slice(0, 300);
  if (text.length < 3) throw new CustomError("Escribe el motivo del rechazo", 400, { reason: "Obligatorio" });
  order.reviewedAt = new Date();
  await rejectOrder(order, text, true);
  return toAdmin(order.toObject());
}

/** Venta en efectivo o por fuera de la web: la orden nace pagada. */
export async function manual(body: any) {
  const raffle = await findRaffleOr404(String(body?.raffleId ?? ""));
  if (!["active", "closed"].includes(raffle.status)) {
    throw new CustomError("Este sorteo no admite ventas", 409);
  }
  const quantity = toInt(body?.quantity, "La cantidad", 1, raffle.totalTickets);
  const buyer = await upsertBuyer(parseBuyer(body?.buyer));
  const order = await Order.create({
    code: newOrderCode(),
    accessKeyHash: newAccessKey().hash,
    raffle: raffle._id,
    buyer: buyer._id,
    quantity,
    unitPrice: raffle.ticketPrice,
    total: raffle.ticketPrice * quantity,
    method: "manual",
    status: "pending",
    expiresAt: null,
  });
  try {
    order.numbers = await allocate(raffle, order._id, quantity, "sold");
    await order.save();
  } catch (error) {
    await order.deleteOne();
    throw error;
  }
  await order.populate("raffle");
  await markPaid(order, { reviewedAt: new Date() });
  return toAdmin((await loadOr404(String(order._id))).toObject());
}
