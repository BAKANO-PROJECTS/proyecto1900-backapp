import express, { Application } from "express";
import authRoutes from "./auth.routes";
import healthRoutes from "./health.routes";
import cronRoutes from "./cron.routes";
import raffleRoutes from "./raffle.routes";
import orderRoutes from "./order.routes";
import ticketRoutes from "./ticket.routes";
import adminRoutes from "./admin.routes";
import { rateLimit } from "../middlewares/rateLimit.middleware";

function routerApi(app: Application) {
  const router = express.Router();
  app.use("/api", router);

  router.use("/health", healthRoutes);
  // Frena la fuerza bruta contra el login del panel.
  router.use("/auth/login", rateLimit(10, 15 * 60_000, "Demasiados intentos. Espera unos minutos."));
  router.use("/auth", authRoutes);
  router.use("/raffles", raffleRoutes);
  router.use("/orders", orderRoutes);
  router.use("/tickets", ticketRoutes);
  router.use("/admin", adminRoutes);
  router.use("/cron", cronRoutes);
}

export default routerApi;
