import { Raffle } from "../models/raffle.model";
import { Order } from "../models/order.model";
import { Buyer } from "../models/buyer.model";
import { Ticket } from "../models/ticket.model";
import { decryptBuyer } from "./buyer.service";
import { countTaken, formatTicket, releaseExpired } from "./ticket.service";
import { publicRaffle } from "./serializers";
import { findRaffleOr404 } from "./raffle.service";
import { buyerIdsFor } from "./orderAdmin.service";

const PAGE_SIZE = 20;

export async function stats() {
  await releaseExpired();
  const raffle =
    (await Raffle.findOne({ status: "active" }).sort({ drawAt: 1 }).lean<any>()) ||
    (await Raffle.findOne({ status: { $ne: "draft" } }).sort({ updatedAt: -1 }).lean<any>());
  const scope = raffle ? { raffle: raffle._id } : {};
  const startOfDay = new Date();
  startOfDay.setUTCHours(5, 0, 0, 0); // medianoche en Ecuador (UTC-5)
  if (startOfDay > new Date()) startOfDay.setUTCDate(startOfDay.getUTCDate() - 1);
  const since = new Date(Date.now() - 13 * 86_400_000);

  const [soldTickets, revenueAgg, pendingReview, pendingPayment, buyers, ordersToday, byDay] = await Promise.all([
    raffle ? countTaken(raffle._id, "sold") : 0,
    Order.aggregate([{ $match: { ...scope, status: "paid" } }, { $group: { _id: null, sum: { $sum: "$total" } } }]),
    Order.countDocuments({ ...scope, status: "review" }),
    Order.countDocuments({ ...scope, status: "pending" }),
    Buyer.countDocuments(),
    Order.countDocuments({ ...scope, createdAt: { $gte: startOfDay } }),
    Order.aggregate([
      { $match: { ...scope, status: "paid", paidAt: { $gte: since } } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$paidAt", timezone: "America/Guayaquil" } },
          tickets: { $sum: "$quantity" },
          revenue: { $sum: "$total" },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);

  return {
    raffle: raffle ? publicRaffle(raffle, soldTickets) : null,
    soldTickets,
    revenue: revenueAgg[0]?.sum ?? 0,
    pendingReview,
    pendingPayment,
    buyers,
    ordersToday,
    salesByDay: byDay.map((d: any) => ({ date: d._id, tickets: d.tickets, revenue: d.revenue })),
  };
}

export async function listBuyers(query: any) {
  const q = String(query.q ?? "").trim();
  const filter = q ? { _id: { $in: await buyerIdsFor(q) } } : {};
  const page = Math.max(1, Number(query.page) || 1);
  const [buyers, total] = await Promise.all([
    Buyer.find(filter).sort({ createdAt: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean<any[]>(),
    Buyer.countDocuments(filter),
  ]);
  const ids = buyers.map((b) => b._id);
  const counts = await Order.aggregate([
    { $match: { buyer: { $in: ids }, status: "paid" } },
    { $group: { _id: "$buyer", orders: { $sum: 1 }, tickets: { $sum: "$quantity" } } },
  ]);
  const byId = new Map(counts.map((c: any) => [String(c._id), c]));
  const items = buyers.map((b) => ({
    ...decryptBuyer(b),
    orders: byId.get(String(b._id))?.orders ?? 0,
    tickets: byId.get(String(b._id))?.tickets ?? 0,
    createdAt: b.createdAt,
  }));
  return { items, total, page, pages: Math.ceil(total / PAGE_SIZE) };
}

export async function listTickets(raffleId: string, query: any) {
  const raffle = await findRaffleOr404(raffleId);
  await releaseExpired(raffle._id);
  const filter: Record<string, unknown> = { raffle: raffle._id };
  const q = String(query.q ?? "").replace(/\D/g, "");
  if (q) filter.number = Number(q);
  const page = Math.max(1, Number(query.page) || 1);
  const [tickets, total] = await Promise.all([
    Ticket.find(filter).sort({ number: 1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean<any[]>(),
    Ticket.countDocuments(filter),
  ]);
  const orders = await Order.find({ _id: { $in: tickets.map((t) => t.order) } })
    .select("code buyer")
    .populate<{ buyer: { name: string } }>("buyer", "name")
    .lean<any[]>();
  const byOrder = new Map(orders.map((o) => [String(o._id), o]));
  const items = tickets.map((t) => {
    const o = byOrder.get(String(t.order));
    return {
      ticket: formatTicket(t.number, raffle.totalTickets),
      status: t.status,
      buyerName: o?.buyer?.name ?? "",
      orderCode: o?.code ?? "",
    };
  });
  return { items, total, page, pages: Math.ceil(total / PAGE_SIZE) };
}
