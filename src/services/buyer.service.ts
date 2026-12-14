import { Buyer, IBuyer } from "../models/buyer.model";
import { BuyerData } from "../utils/validate";
import { blindIndex, decrypt, encrypt } from "../utils/pii";

/**
 * Un comprador por cédula. Si vuelve a comprar con otro correo o celular, se
 * actualizan: lo último que escribió es lo que sirve para contactarlo.
 */
export async function upsertBuyer(data: BuyerData) {
  const documentHash = blindIndex(data.documentId);
  const fields = {
    name: data.name,
    city: data.city,
    documentEnc: encrypt(data.documentId),
    emailEnc: encrypt(data.email),
    phoneEnc: encrypt(data.phone),
    documentHash,
    emailHash: blindIndex(data.email),
  };
  return Buyer.findOneAndUpdate({ documentHash }, fields, { upsert: true, new: true, setDefaultsOnInsert: true });
}

export interface BuyerPlain {
  id: string;
  name: string;
  documentId: string;
  email: string;
  phone: string;
  city: string;
}

/** Solo para el panel admin y para enviar correos: nunca a una ruta pública. */
export function decryptBuyer(b: IBuyer & { _id: unknown }): BuyerPlain {
  return {
    id: String(b._id),
    name: b.name,
    documentId: decrypt(b.documentEnc),
    email: decrypt(b.emailEnc),
    phone: decrypt(b.phoneEnc),
    city: b.city,
  };
}
