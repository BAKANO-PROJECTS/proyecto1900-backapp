import mongoose, { Schema, Types } from "mongoose";

export const RAFFLE_STATUSES = ["draft", "active", "closed", "drawn"] as const;
export type RaffleStatus = (typeof RAFFLE_STATUSES)[number];

export interface IBankAccount {
  bank: string;
  type: string;
  number: string;
  holder: string;
  idNumber: string;
}

export interface IWinner {
  prize: string;
  number: number;
  order: Types.ObjectId;
  buyer: Types.ObjectId;
  buyerName: string; // ya enmascarado: es lo que se publica
  city: string;
  drawnAt: Date;
  // Prueba del sorteo: cuántos boletos pagados participaban y la posición elegida.
  eligible: number;
  pickedIndex: number;
}

export interface IRaffle {
  slug: string;
  title: string;
  subtitle: string;
  prize: { name: string; description: string; images: string[] };
  ticketPrice: number; // centavos
  totalTickets: number;
  minPerOrder: number;
  maxPerOrder: number;
  packs: number[];
  drawAt: Date | null;
  status: RaffleStatus;
  rules: string;
  promo: { active: boolean; title: string; text: string; endsAt: Date | null };
  paymentMethods: { payphone: boolean; transfer: boolean };
  bankAccounts: IBankAccount[];
  winners: IWinner[];
  createdAt?: Date;
  updatedAt?: Date;
}

const bankAccountSchema = new Schema<IBankAccount>(
  {
    bank: { type: String, default: "" },
    type: { type: String, default: "" },
    number: { type: String, default: "" },
    holder: { type: String, default: "" },
    idNumber: { type: String, default: "" },
  },
  { _id: false },
);

const winnerSchema = new Schema<IWinner>(
  {
    prize: { type: String, required: true },
    number: { type: Number, required: true },
    order: { type: Schema.Types.ObjectId, ref: "Order", required: true },
    buyer: { type: Schema.Types.ObjectId, ref: "Buyer", required: true },
    buyerName: { type: String, default: "" },
    city: { type: String, default: "" },
    drawnAt: { type: Date, required: true },
    eligible: { type: Number, required: true },
    pickedIndex: { type: Number, required: true },
  },
  { _id: false },
);

const raffleSchema = new Schema<IRaffle>(
  {
    slug: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true, trim: true },
    subtitle: { type: String, default: "" },
    prize: {
      name: { type: String, default: "" },
      description: { type: String, default: "" },
      images: { type: [String], default: [] },
    },
    ticketPrice: { type: Number, required: true, min: 1 },
    totalTickets: { type: Number, required: true, min: 1 },
    minPerOrder: { type: Number, default: 1 },
    maxPerOrder: { type: Number, default: 50 },
    packs: { type: [Number], default: [1, 3, 5, 10] },
    drawAt: { type: Date, default: null },
    status: { type: String, enum: RAFFLE_STATUSES, default: "draft", index: true },
    rules: { type: String, default: "" },
    promo: {
      active: { type: Boolean, default: false },
      title: { type: String, default: "" },
      text: { type: String, default: "" },
      endsAt: { type: Date, default: null },
    },
    paymentMethods: {
      payphone: { type: Boolean, default: true },
      transfer: { type: Boolean, default: true },
    },
    bankAccounts: { type: [bankAccountSchema], default: [] },
    winners: { type: [winnerSchema], default: [] },
  },
  { timestamps: true },
);

export const Raffle = mongoose.models.Raffle || mongoose.model<IRaffle>("Raffle", raffleSchema);
