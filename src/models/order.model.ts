import mongoose, { Schema, Types } from "mongoose";

export const ORDER_STATUSES = ["pending", "review", "paid", "rejected", "expired"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const PAYMENT_METHODS = ["payphone", "transfer", "manual"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface IOrder {
  code: string;
  // Solo el hash: la llave en claro se entrega una vez al comprador.
  accessKeyHash: string;
  raffle: Types.ObjectId;
  buyer: Types.ObjectId;
  quantity: number;
  unitPrice: number;
  total: number;
  method: PaymentMethod;
  status: OrderStatus;
  numbers: number[];
  expiresAt: Date | null;
  clientTransactionId: string | null;
  payphone: Record<string, unknown> | null;
  receipt: { publicId: string; resourceType: string; format: string; uploadedAt: Date } | null;
  rejectReason: string;
  reviewedAt: Date | null;
  paidAt: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

const orderSchema = new Schema<IOrder>(
  {
    code: { type: String, required: true, unique: true, index: true },
    accessKeyHash: { type: String, required: true, select: false },
    raffle: { type: Schema.Types.ObjectId, ref: "Raffle", required: true, index: true },
    buyer: { type: Schema.Types.ObjectId, ref: "Buyer", required: true, index: true },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true },
    total: { type: Number, required: true },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    status: { type: String, enum: ORDER_STATUSES, default: "pending", index: true },
    numbers: { type: [Number], default: [] },
    expiresAt: { type: Date, default: null },
    clientTransactionId: { type: String, default: null },
    payphone: { type: Schema.Types.Mixed, default: null },
    receipt: {
      type: new Schema(
        { publicId: String, resourceType: String, format: String, uploadedAt: Date },
        { _id: false },
      ),
      default: null,
    },
    rejectReason: { type: String, default: "" },
    reviewedAt: { type: Date, default: null },
    paidAt: { type: Date, default: null },
  },
  { timestamps: true },
);

orderSchema.index({ status: 1, expiresAt: 1 });
// sparse no sirve con null por defecto: el índice parcial solo cuenta los que tienen valor.
orderSchema.index(
  { clientTransactionId: 1 },
  { unique: true, partialFilterExpression: { clientTransactionId: { $type: "string" } } },
);

export const Order = mongoose.models.Order || mongoose.model<IOrder>("Order", orderSchema);
