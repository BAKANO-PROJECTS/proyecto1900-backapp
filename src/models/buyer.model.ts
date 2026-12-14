import mongoose, { Schema } from "mongoose";

/**
 * Comprador. Cédula, correo y celular van cifrados (utils/pii.ts); los *Hash
 * son índices ciegos para buscar sin descifrar. El nombre queda en claro para
 * poder buscarlo en el panel y porque se publica enmascarado si gana.
 */
export interface IBuyer {
  name: string;
  city: string;
  documentEnc: string;
  emailEnc: string;
  phoneEnc: string;
  documentHash: string;
  emailHash: string;
  createdAt?: Date;
  updatedAt?: Date;
}

const buyerSchema = new Schema<IBuyer>(
  {
    name: { type: String, required: true, trim: true },
    city: { type: String, default: "" },
    documentEnc: { type: String, required: true },
    emailEnc: { type: String, required: true },
    phoneEnc: { type: String, required: true },
    documentHash: { type: String, required: true, unique: true, index: true },
    emailHash: { type: String, required: true, index: true },
  },
  { timestamps: true },
);

export const Buyer = mongoose.models.Buyer || mongoose.model<IBuyer>("Buyer", buyerSchema);
