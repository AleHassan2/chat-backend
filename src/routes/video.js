import express from "express";
import { protect } from "../middleware/auth.js";
import {
  getCallHistory,
  getCallById,
  updateCallQuality,
  deleteCallHistory,
  getCallStats,
} from "../controllers/video.js";

const router = express.Router();

// Apply authentication middleware to all routes
router.use(protect);

// Get user's call history
router.get("/history", getCallHistory);

// Get specific call details
router.get("/call/:id", getCallById);

// Update call quality rating
router.put("/call/:id/quality", updateCallQuality);

// Delete call from history
router.delete("/call/:id", deleteCallHistory);

// Get user's call statistics
router.get("/stats", getCallStats);

export default router;
