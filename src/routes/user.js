import express from "express";
import { protect } from "../middleware/auth.js";
import {
  acceptFriendRequest,
  getFriendRequests,
  getFriends,
  getOnlineUsers,
  getOutgoingFriendRequests,
  getRecommendedUsers,
  sendFriendRequest,
} from "../controllers/user.js";

const router = express.Router();
router.use(protect);

router.get("/get-recommended-users", getRecommendedUsers);
router.get("/get-friends", getFriends);
router.get("/get-online-users", getOnlineUsers);
router.post("/send-friend-request/:id", sendFriendRequest);
router.post("/accept-friend-request/:id", acceptFriendRequest);
router.get("/get-friend-requests", getFriendRequests);
router.get("/get-outgoing-friend-requests", getOutgoingFriendRequests);

export default router;
