import { Types } from "mongoose";
import { Raffle, IRaffle, RAFFLE_STATUSES } from "../models/raffle.model";
import { Ticket } from "../models/ticket.model";
import { CustomError } from "../errors/customError.error";
import { slugify } from "../utils/slugify";
import { MIN_TICKETS_PER_ORDER } from "../config/sales";
import { toInt } from "../utils/validate";
import { countTaken, releaseExpired } from "./ticket.service";
import { adminRaffle, publicRaffle } from "./serializers";

export async function findRaffleOr404(id: string) {
  if (!Types.ObjectId.isValid(id)) throw new CustomError("Sorteo no encontrado", 404);
  const raffle = await Raffle.findById(id);
  if (!raffle) throw new CustomError("Sorteo no encontrado", 404);
  return raffle;
}

/** El activo; si no hay, el último sorteado (para mostrar ganadores); si no, 404. */
export async function getCurrent() {
  const raffle =
    (await Raffle.findOne({ status: "active" }).sort({ drawAt: 1, createdAt: -1 }).lean<any>()) ||
    (await Raffle.findOne({ status: { $in: ["closed", "drawn"] } }).sort({ updatedAt: -1 }).lean<any>());
  if (!raffle) throw new CustomError("No hay un sorteo publicado", 404);
  return publicRaffle(raffle, await countTaken(raffle._id, "sold"));
}

export async function getBySlug(slug: string) {
  const raffle = await Raffle.findOne({ slug, status: { $ne: "draft" } }).lean<any>();
  if (!raffle) throw new CustomError("Sorteo no encontrado", 404);
  return publicRaffle(raffle, await countTaken(raffle._id, "sold"));
}

async function toAdmin(raffle: any) {
  const [sold, reserved] = await Promise.all([
    countTaken(raffle._id, "sold"),
    countTaken(raffle._id, "reserved"),
  ]);
  return adminRaffle(raffle, sold, reserved);
}

export async function listAdmin() {
  await releaseExpired();
  const raffles = await Raffle.find().sort({ createdAt: -1 }).lean<any[]>();
  return Promise.all(raffles.map(toAdmin));
}

const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

/** Valida el formulario del admin; con `partial` solo lo que venga. */
function parseInput(body: any, partial: boolean): Partial<IRaffle> {
  const out: Partial<IRaffle> = {};
  const has = (k: string) => !partial || body?.[k] !== undefined;
  if (has("title")) {
    out.title = str(body.title, 120);
    if (out.title.length < 3) throw new CustomError("El título es obligatorio", 400, { title: "Obligatorio" });
  }
  if (has("subtitle")) out.subtitle = str(body.subtitle, 200);
  if (has("prize")) {
    out.prize = { name: str(body.prize?.name, 120), description: str(body.prize?.description, 2000), images: [] };
  }
  if (has("ticketPrice")) out.ticketPrice = toInt(body.ticketPrice, "El precio", 1, 1_000_000);
  if (has("totalTickets")) out.totalTickets = toInt(body.totalTickets, "La cantidad de boletos", 1, 1_000_000);
  if (has("minPerOrder")) {
    out.minPerOrder = toInt(
      body.minPerOrder ?? MIN_TICKETS_PER_ORDER,
      "El mínimo por compra",
      MIN_TICKETS_PER_ORDER,
      1000,
    );
  }
  if (has("maxPerOrder")) out.maxPerOrder = toInt(body.maxPerOrder ?? 50, "El máximo por compra", 1, 1000);
  if (has("packs")) {
    const packs = Array.isArray(body.packs) ? body.packs : [];
    out.packs = [...new Set(packs.map((p: unknown) => toInt(p, "Cada paquete", 1, 1000)))].sort(
      (a: any, b: any) => a - b,
    ) as number[];
  }
  if (has("drawAt")) {
    const d = body.drawAt ? new Date(body.drawAt) : null;
    if (d && Number.isNaN(d.getTime())) throw new CustomError("Fecha del sorteo no válida", 400);
    out.drawAt = d;
  }
  if (has("status")) {
    if (!RAFFLE_STATUSES.includes(body.status)) throw new CustomError("Estado no válido", 400);
    out.status = body.status;
  }
  if (has("rules")) out.rules = str(body.rules, 20000);
  if (has("promo")) {
    const fin = body.promo?.endsAt ? new Date(body.promo.endsAt) : null;
    if (fin && Number.isNaN(fin.getTime())) throw new CustomError("Fecha de fin de la promo no válida", 400);
    out.promo = {
      active: Boolean(body.promo?.active),
      title: str(body.promo?.title, 80),
      text: str(body.promo?.text, 500),
      endsAt: fin,
    };
    if (out.promo.active && (!out.promo.title || !fin)) {
      throw new CustomError("La promo activa necesita título y fecha de fin", 400);
    }
  }
  if (has("paymentMethods")) {
    out.paymentMethods = {
      payphone: Boolean(body.paymentMethods?.payphone),
      transfer: Boolean(body.paymentMethods?.transfer),
    };
  }
  if (has("bankAccounts")) {
    const list = Array.isArray(body.bankAccounts) ? body.bankAccounts.slice(0, 6) : [];
    out.bankAccounts = list.map((a: any) => ({
      bank: str(a?.bank, 60),
      type: str(a?.type, 30),
      number: str(a?.number, 30),
      holder: str(a?.holder, 80),
      idNumber: str(a?.idNumber, 20),
    }));
  }
  return out;
}

function checkLimits(r: { minPerOrder: number; maxPerOrder: number; totalTickets: number }) {
  if (r.minPerOrder > r.maxPerOrder) throw new CustomError("El mínimo por compra no puede superar el máximo", 400);
  if (r.maxPerOrder > r.totalTickets) throw new CustomError("El máximo por compra supera el total de boletos", 400);
}

export async function create(body: unknown) {
  const data = parseInput(body, false);
  checkLimits(data as any);
  let slug = slugify(data.title!) || "sorteo";
  if (await Raffle.exists({ slug })) slug = `${slug}-${Date.now().toString(36)}`;
  const raffle = await Raffle.create({ ...data, slug });
  return toAdmin(raffle.toObject());
}

export async function update(id: string, body: unknown) {
  const raffle = await findRaffleOr404(id);
  const data = parseInput(body, true);
  if (data.prize) data.prize.images = raffle.prize.images;
  if (data.totalTickets !== undefined && data.totalTickets !== raffle.totalTickets) {
    const taken = await countTaken(raffle._id);
    if (data.totalTickets < taken) {
      throw new CustomError(`Ya hay ${taken} boletos tomados: el total no puede ser menor`, 409);
    }
    const max = await Ticket.findOne({ raffle: raffle._id }).sort({ number: -1 }).lean<any>();
    if (max && max.number >= data.totalTickets) {
      throw new CustomError("Hay boletos con números por encima del nuevo total", 409);
    }
  }
  raffle.set(data);
  checkLimits(raffle);
  await raffle.save();
  return toAdmin(raffle.toObject());
}

export async function remove(id: string) {
  const raffle = await findRaffleOr404(id);
  if (await Ticket.exists({ raffle: raffle._id })) {
    throw new CustomError("Este sorteo ya tiene boletos: ciérralo en lugar de eliminarlo", 409);
  }
  await raffle.deleteOne();
}

export async function addImage(id: string, url: string) {
  const raffle = await findRaffleOr404(id);
  raffle.prize.images.push(url);
  await raffle.save();
  return { url };
}

export async function removeImage(id: string, url: string) {
  const raffle = await findRaffleOr404(id);
  raffle.prize.images = raffle.prize.images.filter((u: string) => u !== url);
  await raffle.save();
  return toAdmin(raffle.toObject());
}
