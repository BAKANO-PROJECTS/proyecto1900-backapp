import mongoose, { Schema, Types } from "mongoose";

export const TICKET_STATUSES = ["reserved", "sold"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

/**
 * Un documento por boleto tomado. El índice único (raffle, number) es lo que
 * garantiza que un número nunca se venda dos veces, aunque dos personas compren
 * en el mismo segundo y en servidores distintos.
 */
export interface ITicket {
  raffle: Types.ObjectId;
  number: number;
  order: Types.ObjectId;
  status: TicketStatus;
  createdAt?: Date;
}

const ticketSchema = new Schema<ITicket>(
  {
    raffle: { type: Schema.Types.ObjectId, ref: "Raffle", required: true },
    number: { type: Number, required: true },
    order: { type: Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    status: { type: String, enum: TICKET_STATUSES, default: "reserved" },
  },
  { timestamps: true },
);

ticketSchema.index({ raffle: 1, number: 1 }, { unique: true });
ticketSchema.index({ raffle: 1, status: 1, number: 1 });

export const Ticket = mongoose.models.Ticket || mongoose.model<ITicket>("Ticket", ticketSchema);
