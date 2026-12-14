import crypto from "crypto";
import { Ticket } from "../models/ticket.model";
import { Order } from "../models/order.model";
import { Buyer } from "../models/buyer.model";
import { CustomError } from "../errors/customError.error";
import { maskName } from "../utils/pii";
import { findRaffleOr404 } from "./raffle.service";
import { decryptBuyer } from "./buyer.service";
import { formatTicket } from "./ticket.service";

/**
 * Elige un ganador entre los boletos PAGADOS que todavía no ganaron.
 * El azar sale de crypto.randomInt (CSPRNG del sistema), nunca de Math.random,
 * y queda registrado cuántos boletos participaban y qué posición salió.
 */
export async function draw(raffleId: string, prizeInput: unknown) {
  const prize = String(prizeInput ?? "").trim().slice(0, 120);
  if (prize.length < 2) throw new CustomError("Escribe qué premio se sortea", 400, { prize: "Obligatorio" });

  const raffle = await findRaffleOr404(raffleId);
  if (raffle.status === "draft") throw new CustomError("El sorteo todavía es un borrador", 409);
  if (raffle.winners.some((w: { prize: string }) => w.prize.toLowerCase() === prize.toLowerCase())) {
    throw new CustomError(`"${prize}" ya fue sorteado`, 409);
  }

  const excluded = raffle.winners.map((w: { number: number }) => w.number);
  const filter = { raffle: raffle._id, status: "sold", number: { $nin: excluded } };
  const eligible = await Ticket.countDocuments(filter);
  if (!eligible) throw new CustomError("No hay boletos pagados para sortear", 409);

  const pickedIndex = crypto.randomInt(eligible);
  const ticket = await Ticket.findOne(filter).sort({ number: 1 }).skip(pickedIndex).lean<any>();
  if (!ticket) throw new CustomError("No se pudo elegir el boleto, intenta de nuevo", 500);

  const order = await Order.findById(ticket.order).lean<any>();
  const buyerDoc = await Buyer.findById(order?.buyer).lean<any>();
  if (!order || !buyerDoc) throw new CustomError("El boleto ganador no tiene comprador", 500);
  const buyer = decryptBuyer(buyerDoc);

  const winner = {
    prize,
    number: ticket.number,
    order: order._id,
    buyer: buyerDoc._id,
    buyerName: maskName(buyer.name),
    city: buyer.city,
    drawnAt: new Date(),
    eligible,
    pickedIndex,
  };
  raffle.winners.push(winner);
  raffle.status = "drawn";
  await raffle.save();
  console.log(`[sorteo] ${raffle.slug} · ${prize} · boleto ${ticket.number} · ${pickedIndex}/${eligible}`);

  return {
    winner: {
      prize,
      ticket: formatTicket(ticket.number, raffle.totalTickets),
      buyerName: winner.buyerName,
      city: winner.city,
      drawnAt: winner.drawnAt,
    },
    buyer: { name: buyer.name, phone: buyer.phone, email: buyer.email, city: buyer.city, orderCode: order.code },
  };
}
