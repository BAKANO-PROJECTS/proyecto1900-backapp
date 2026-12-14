import { Order } from "../models/order.model";
import { Buyer } from "../models/buyer.model";
import { CustomError } from "../errors/customError.error";
import { confirmTickets, formatTicket, releaseOrder } from "./ticket.service";
import { decryptBuyer } from "./buyer.service";
import { publicOrder } from "./serializers";
import { sendPaid, sendRejected, MailOrder } from "./orderEmail.service";
import * as payphone from "./payphone.service";

function mailData(order: any): MailOrder {
  return {
    code: order.code,
    raffleTitle: order.raffle.title,
    tickets: order.numbers.map((n: number) => formatTicket(n, order.raffle.totalTickets)),
    total: order.total,
    drawAt: order.raffle.drawAt,
  };
}

async function buyerOf(order: any) {
  const buyer = await Buyer.findById(order.buyer).lean<any>();
  return buyer ? decryptBuyer(buyer) : null;
}

/**
 * Marca una orden como pagada. El cambio de estado es atómico: si dos
 * confirmaciones llegan juntas (el comprador recarga), solo una envía el correo.
 * `order` debe venir con `raffle` poblado.
 */
export async function markPaid(order: any, extra: Record<string, unknown> = {}) {
  const numbers = await confirmTickets(order.raffle, order._id, order.quantity);
  const res = await Order.updateOne(
    { _id: order._id, status: { $ne: "paid" } },
    { $set: { status: "paid", numbers, paidAt: new Date(), expiresAt: null, ...extra } },
  );
  Object.assign(order, { status: "paid", numbers, expiresAt: null, ...extra });
  if (res.modifiedCount === 1) {
    const buyer = await buyerOf(order);
    if (buyer) await sendPaid(buyer.email, buyer.name, mailData(order));
  }
  return order;
}

export async function rejectOrder(order: any, reason: string, notify: boolean) {
  await releaseOrder(order._id);
  order.status = "rejected";
  order.rejectReason = reason;
  order.numbers = [];
  order.expiresAt = null;
  await order.save();
  if (notify) {
    const buyer = await buyerOf(order);
    if (buyer) await sendRejected(buyer.email, buyer.name, mailData(order), reason);
  }
  return order;
}

/** Lo llama la página /pago/respuesta apenas carga. Idempotente. */
export async function confirmPayphone(body: any) {
  const id = Number(body?.id);
  const clientTransactionId = String(body?.clientTransactionId ?? "");
  if (!Number.isInteger(id) || id <= 0 || !clientTransactionId) {
    throw new CustomError("Faltan los datos del pago", 400);
  }
  const order = await Order.findOne({ clientTransactionId }).populate("raffle");
  if (!order) throw new CustomError("Orden no encontrada", 404);
  if (order.status === "paid") return { order: publicOrder(order.toObject() as any) };

  const result = await payphone.confirm(id, clientTransactionId);
  order.payphone = result;

  if (result.statusCode === 3) {
    if (Number(result.amount) !== order.total) {
      await order.save();
      console.error(`[payphone] monto distinto en ${order.code}: ${result.amount} vs ${order.total}`);
      throw new CustomError("El monto pagado no coincide con tu orden. Escríbenos por WhatsApp.", 409);
    }
    await markPaid(order, { payphone: result });
  } else if (result.statusCode === 2) {
    await rejectOrder(order, "El pago fue cancelado o rechazado", false);
  } else {
    await order.save();
  }
  return { order: publicOrder(order.toObject() as any) };
}
