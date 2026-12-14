import axios from "axios";
import { env } from "../config/env";
import { CustomError } from "../errors/customError.error";

const CONFIRM_URL = "https://paymentbox.payphonetodoesposible.com/api/confirm";

export interface PayphoneConfirmation {
  statusCode: number; // 3 aprobado, 2 cancelado
  transactionStatus: string;
  amount: number;
  clientTransactionId: string;
  transactionId: number;
  authorizationCode?: string;
  cardBrand?: string;
  lastDigits?: string;
  [key: string]: unknown;
}

/** Confirma contra Payphone. Sin confirmar en 5 minutos, Payphone reversa el cobro. */
export async function confirm(id: number, clientTxId: string): Promise<PayphoneConfirmation> {
  if (!env.PAYPHONE_TOKEN) throw new CustomError("El pago con tarjeta no está disponible", 503);
  try {
    const { data } = await axios.post(
      CONFIRM_URL,
      { id, clientTxId },
      { headers: { Authorization: `Bearer ${env.PAYPHONE_TOKEN}` }, timeout: 20000 },
    );
    return data;
  } catch (error: any) {
    const message = error?.response?.data?.message || "No pudimos confirmar el pago con Payphone";
    // 4xx de Payphone (transacción inexistente) es culpa del pedido; lo demás, 502.
    throw new CustomError(message, error?.response?.status && error.response.status < 500 ? 400 : 502);
  }
}
