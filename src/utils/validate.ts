import { CustomError } from "../errors/customError.error";

/**
 * Cédula ecuatoriana: 10 dígitos, provincia 01-24 (o 30 para ecuatorianos en el
 * exterior), tercer dígito < 6 y dígito verificador por módulo 10 con
 * coeficientes 2,1,2,1… (si el producto pasa de 9 se le resta 9).
 */
export function isValidCedula(value: string): boolean {
  if (!/^\d{10}$/.test(value)) return false;
  const province = Number(value.slice(0, 2));
  if (!((province >= 1 && province <= 24) || province === 30)) return false;
  if (Number(value[2]) >= 6) return false;
  const sum = [...value.slice(0, 9)].reduce((acc, d, i) => {
    let n = Number(d) * (i % 2 === 0 ? 2 : 1);
    if (n > 9) n -= 9;
    return acc + n;
  }, 0);
  return (10 - (sum % 10)) % 10 === Number(value[9]);
}

/** Cédula, RUC de persona natural (cédula + 001) o pasaporte. */
export function isValidDocument(value: string): boolean {
  if (/^\d{10}$/.test(value)) return isValidCedula(value);
  if (/^\d{13}$/.test(value)) return value.endsWith("001") && isValidCedula(value.slice(0, 10));
  return /^[A-Z0-9]{5,20}$/i.test(value) && /[A-Z]/i.test(value);
}

/** 09XXXXXXXX o +5939XXXXXXXX → siempre 09XXXXXXXX. Vacío si no es válido. */
export function normalizePhone(value: string): string {
  const digits = value.replace(/[^\d+]/g, "");
  if (/^09\d{8}$/.test(digits)) return digits;
  if (/^\+?5939\d{8}$/.test(digits)) return `0${digits.slice(-9)}`;
  return "";
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export interface BuyerData {
  name: string;
  documentId: string;
  email: string;
  phone: string;
  city: string;
}

/** Valida y normaliza los datos del comprador. Lanza 400 con el error de cada campo. */
export function parseBuyer(input: unknown): BuyerData {
  const raw = (input ?? {}) as Record<string, unknown>;
  const str = (k: string) => String(raw[k] ?? "").trim();
  const data: BuyerData = {
    name: str("name").replace(/\s+/g, " "),
    documentId: str("documentId").replace(/[\s-]/g, "").toUpperCase(),
    email: str("email").toLowerCase(),
    phone: normalizePhone(str("phone")),
    city: str("city").replace(/\s+/g, " "),
  };
  const details: Record<string, string> = {};
  if (data.name.length < 3 || data.name.length > 80) details.name = "Escribe tu nombre completo";
  if (!isValidDocument(data.documentId)) details.documentId = "Cédula, RUC o pasaporte no válido";
  if (!EMAIL.test(data.email) || data.email.length > 120) details.email = "Correo no válido";
  if (!data.phone) details.phone = "Celular no válido (09XXXXXXXX)";
  if (data.city.length < 2 || data.city.length > 60) details.city = "Escribe tu ciudad";
  if (Object.keys(details).length) throw new CustomError("Revisa los datos marcados", 400, details);
  return data;
}

export function toInt(value: unknown, field: string, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new CustomError(`${field} debe ser un número entre ${min} y ${max}`, 400);
  }
  return n;
}
