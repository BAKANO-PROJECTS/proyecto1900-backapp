import crypto from "crypto";
import { Order, PaymentMethod } from "../models/order.model";
import { Buyer } from "../models/buyer.model";
import { CustomError } from "../errors/customError.error";
import { env } from "../config/env";
import { saleLimits } from "../config/sales";
import { parseBuyer, toInt } from "../utils/validate";
import { blindIndex, sha256 } from "../utils/pii";
import { findRaffleOr404 } from "./raffle.service";
import { upsertBuyer } from "./buyer.service";
import { allocate, formatTicket, releaseExpired } from "./ticket.service";
import { isPayphoneConfigured, publicOrder } from "./serializers";
import { isCloudinaryConfigured, uploadPrivate } from "./cloudinary.service";
import { sendReserved } from "./orderEmail.service";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sin 0/O ni 1/I: se dictan por teléfono

export function newOrderCode(): string {
  let code = "";
  for (let i = 0; i < 6; i++) code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return `P19-${code}`;
}

export function newAccessKey() {
  const key = crypto.randomBytes(24).toString("base64url");
  return { key, hash: sha256(key) };
}

function ecuadorPhone(phone: string) {
  return `+593${phone.slice(1)}`;
}

/** Crea la orden, aparta los números al azar y devuelve lo necesario para pagar. */
export async function createOrder(body: any) {
  if (body?.acceptTerms !== true) {
    throw new CustomError("Debes aceptar las bases del sorteo", 400, { acceptTerms: "Obligatorio" });
  }
  const method = body?.method as PaymentMethod;
  if (method !== "payphone" && method !== "transfer") throw new CustomError("Elige un método de pago", 400);

  const raffle = await findRaffleOr404(String(body?.raffleId ?? ""));
  if (raffle.status !== "active") throw new CustomError("Este sorteo no está recibiendo compras", 409);
  if (raffle.drawAt && raffle.drawAt.getTime() <= Date.now()) {
    throw new CustomError("La venta cerró: el sorteo ya empezó", 409);
  }
  const limits = saleLimits(raffle);
  const quantity = toInt(body?.quantity, "La cantidad", limits.min, limits.max);
  const data = parseBuyer(body?.buyer);

  if (method === "payphone" && !(raffle.paymentMethods.payphone && isPayphoneConfigured())) {
    throw new CustomError("El pago con tarjeta no está disponible por ahora", 409);
  }
  if (method === "transfer" && !(raffle.paymentMethods.transfer && raffle.bankAccounts.length)) {
    throw new CustomError("El pago por transferencia no está disponible por ahora", 409);
  }

  const buyer = await upsertBuyer(data);
  const { key, hash } = newAccessKey();
  const code = newOrderCode();
  const holdMs =
    method === "payphone" ? env.PAYPHONE_HOLD_MINUTES * 60_000 : env.TRANSFER_HOLD_HOURS * 3_600_000;
  const total = raffle.ticketPrice * quantity;

  const order = await Order.create({
    code,
    accessKeyHash: hash,
    raffle: raffle._id,
    buyer: buyer._id,
    quantity,
    unitPrice: raffle.ticketPrice,
    total,
    method,
    status: "pending",
    expiresAt: new Date(Date.now() + holdMs),
    clientTransactionId: method === "payphone" ? `${code}-${Date.now().toString(36)}` : null,
  });

  try {
    order.numbers = await allocate(raffle, order._id, quantity, "reserved");
    await order.save();
  } catch (error) {
    await order.deleteOne();
    throw error;
  }

  const populated = { ...order.toObject(), raffle: raffle.toObject() } as any;
  const result: Record<string, unknown> = { order: publicOrder(populated, key) };

  if (method === "payphone") {
    result.payphone = {
      token: env.PAYPHONE_TOKEN,
      storeId: env.PAYPHONE_STORE_ID,
      clientTransactionId: order.clientTransactionId,
      amount: total,
      amountWithoutTax: total, // shortcut: sin desglose de IVA hasta que el cliente confirme cómo factura
      currency: "USD",
      reference: `Boletos ${raffle.title}`.slice(0, 100),
      email: data.email,
      phoneNumber: ecuadorPhone(data.phone),
      documentId: data.documentId,
    };
  } else {
    result.transfer = { bankAccounts: raffle.bankAccounts, amount: total };
    const url = `${env.FRONTEND_URL}/orden/${code}?key=${key}`;
    await sendReserved(
      data.email,
      data.name,
      {
        code,
        raffleTitle: raffle.title,
        tickets: order.numbers.map((n: number) => formatTicket(n, raffle.totalTickets)),
        total,
        drawAt: raffle.drawAt,
      },
      url,
      env.TRANSFER_HOLD_HOURS,
    );
  }
  return result;
}

/** Busca una orden por código y valida su llave en tiempo constante. */
export async function findWithKey(code: string, key: string) {
  const order = await Order.findOne({ code: String(code).toUpperCase() }).select("+accessKeyHash");
  const given = Buffer.from(sha256(String(key ?? "")));
  const valid = order && crypto.timingSafeEqual(Buffer.from(order.accessKeyHash), given);
  if (!order || !valid) throw new CustomError("Orden no encontrada", 404);
  // Se lee de nuevo tras liberar vencidas: así la orden refleja si ya expiró.
  await releaseExpired(order.raffle);
  const fresh = await Order.findById(order._id).populate("raffle");
  if (!fresh) throw new CustomError("Orden no encontrada", 404);
  return fresh;
}

export async function getOrder(code: string, key: string) {
  return publicOrder((await findWithKey(code, key)).toObject() as any);
}

const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"];

export async function uploadReceipt(code: string, key: string, file?: Express.Multer.File) {
  const order = await findWithKey(code, key);
  if (order.method !== "transfer") throw new CustomError("Esta orden no es por transferencia", 409);
  if (!["pending", "review"].includes(order.status)) {
    throw new CustomError("Esta orden ya no recibe comprobantes", 409);
  }
  if (!file) throw new CustomError("Adjunta la foto o PDF del comprobante", 400);
  if (!RECEIPT_TYPES.includes(file.mimetype)) {
    throw new CustomError("El comprobante debe ser una imagen o un PDF", 400);
  }
  if (!isCloudinaryConfigured()) {
    throw new CustomError("No podemos recibir comprobantes en este momento. Envíalo por WhatsApp con tu número de orden.", 503);
  }
  const receipt = await uploadPrivate(file.buffer, "proyecto1900/comprobantes");
  order.receipt = { ...receipt, uploadedAt: new Date() };
  order.status = "review";
  order.expiresAt = null; // con comprobante, los números ya no se liberan solos
  await order.save();
  return publicOrder(order.toObject() as any);
}

/** "Mis boletos": la cédula y el correo deben ser del mismo comprador. */
export async function lookup(body: any) {
  const documentId = String(body?.documentId ?? "").replace(/[\s-]/g, "").toUpperCase();
  const email = String(body?.email ?? "").trim().toLowerCase();
  if (!documentId || !email) throw new CustomError("Escribe tu cédula y tu correo", 400);
  const buyer = await Buyer.findOne({ documentHash: blindIndex(documentId), emailHash: blindIndex(email) });
  if (!buyer) return { orders: [] };
  await releaseExpired();
  const orders = await Order.find({ buyer: buyer._id, status: { $in: ["pending", "review", "paid"] } })
    .sort({ createdAt: -1 })
    .limit(30)
    .populate("raffle")
    .lean<any[]>();
  return { orders: orders.map((o) => publicOrder(o)) };
}
