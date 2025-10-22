import express from "express";
import { protect } from "../middleware/auth.js";
import { getStreamToken } from "../controllers/chat.js";
const router = express.Router();

router.get("/stream-token", protect, getStreamToken);

export default router;
