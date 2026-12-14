import { Router } from "express";
import * as orderController from "../controllers/order.controller";
import { rateLimit } from "../middlewares/rateLimit.middleware";

const router = Router();

// Bajo a propósito: evita que alguien pruebe cédulas y correos en masa.
router.post("/lookup", rateLimit(5, 60_000, "Demasiados intentos. Espera un minuto."), orderController.lookup);

export default router;
