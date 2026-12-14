import crypto from "crypto";
import { env } from "../config/env";

/**
 * Datos personales del comprador cifrados en la base (AES-256-GCM).
 * Formato guardado: "v1:<iv>:<tag>:<cifrado>" en base64. GCM autentica: si
 * alguien altera el valor en la base, descifrar falla en vez de devolver basura.
 */
const encKey = Buffer.from(env.PII_ENCRYPTION_KEY, "base64");
const hashKey = Buffer.from(env.PII_HASH_KEY, "base64");

if (encKey.length !== 32 || hashKey.length !== 32) {
  throw new Error("PII_ENCRYPTION_KEY y PII_HASH_KEY deben ser 32 bytes en base64");
}

export function encrypt(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encKey, iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64"), tag.toString("base64"), data.toString("base64")].join(":");
}

export function decrypt(stored: string): string {
  if (!stored) return "";
  const [version, iv, tag, data] = stored.split(":");
  if (version !== "v1") throw new Error("Formato de cifrado desconocido");
  const decipher = crypto.createDecipheriv("aes-256-gcm", encKey, Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}

/** Índice ciego: permite buscar por cédula o correo sin guardarlos en claro. */
export function blindIndex(value: string): string {
  return crypto.createHmac("sha256", hashKey).update(value.trim().toLowerCase()).digest("hex");
}

export function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

/** "Juan Pérez López" → "Juan P." Lo único que se publica del ganador. */
export function maskName(name: string): string {
  const [first = "", second = ""] = name.trim().split(/\s+/);
  return second ? `${first} ${second[0].toUpperCase()}.` : first;
}
