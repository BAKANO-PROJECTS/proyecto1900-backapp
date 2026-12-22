/**
 * Crea el primer sorteo con datos de ejemplo, marcados "[Por confirmar]", para
 * que la web tenga algo que mostrar mientras el cliente confirma premio,
 * precio, cantidad y fecha. Idempotente: si el slug existe no hace nada.
 * Uso: npm run seed:raffle
 */
import "dotenv/config";
import mongoose from "mongoose";
import { env } from "../config/env";
import { Raffle } from "../models/raffle.model";

const SLUG = "gran-sorteo-febrero-2027";

async function main() {
  await mongoose.connect(env.DB_URI);
  if (await Raffle.exists({ slug: SLUG })) {
    console.log(`= El sorteo ${SLUG} ya existe, no se toca`);
  } else {
    await Raffle.create({
      slug: SLUG,
      title: "Gran Sorteo de Febrero",
      subtitle: "Nombre del sorteo [Por confirmar]",
      prize: {
        name: "Premio mayor [Por confirmar]",
        description: "Descripción del premio [Por confirmar con el cliente].",
        images: [],
      },
      ticketPrice: 200, // [Por confirmar] $2,00
      totalTickets: 10000, // [Por confirmar]
      minPerOrder: 5, // pedido del cliente: vender desde 5 boletos
      maxPerOrder: 50,
      packs: [5, 10, 20],
      drawAt: new Date("2027-02-27T20:00:00-05:00"), // [Por confirmar] fecha exacta
      status: "active",
      rules:
        "[Por confirmar] Bases y condiciones del sorteo.\n\n1. Organizador: Jimmy Nelson Ordóñez Torres, Cuenca, Ecuador.\n2. Vigencia: desde la publicación hasta la fecha del sorteo.\n3. Mecánica: cada boleto pagado tiene un número único asignado al azar. El ganador se elige al azar entre los boletos pagados y se anuncia en vivo en www.proyecto1900.com.\n4. Entrega del premio: [Por confirmar].\n5. Datos personales: se usan solo para contactar al ganador y se guardan cifrados.",
      paymentMethods: { payphone: true, transfer: true },
      bankAccounts: [
        {
          bank: "[Banco por confirmar]",
          type: "Ahorros",
          number: "0000000000",
          holder: "Jimmy Nelson Ordóñez Torres",
          idNumber: "[Por confirmar]",
        },
      ],
    });
    console.log(`✔ Sorteo de ejemplo creado: ${SLUG}`);
  }
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error("✖ No se pudo sembrar el sorteo:", error.message);
  await mongoose.disconnect();
  process.exitCode = 1;
});
