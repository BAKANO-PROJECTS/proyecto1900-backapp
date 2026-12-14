import { Router } from "express";
import * as raffleController from "../controllers/raffle.controller";

const router = Router();

router.get("/current", raffleController.current);
router.get("/:slug", raffleController.bySlug);

export default router;
