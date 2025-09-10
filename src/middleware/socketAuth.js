// src/middleware/socketAuth.js
import jwt from "jsonwebtoken";
import User from "../models/User.js";

export const authenticateSocket = async (socket, next) => {
  try {
    // Get token from handshake
    const token =
      socket.handshake.auth.token ||
      socket.handshake.headers.authorization?.split(" ")[1] ||
      socket.request.headers.cookie?.split("token=")[1]?.split(";")[0];

    if (!token) {
      return next(new Error("Authentication error: No token provided"));
    }

    // Verify token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id)
      .select("-password")
      .populate("friends", "username fullName profilePic");

    if (!user) {
      return next(new Error("Authentication error: User not found"));
    }

    // Attach user to socket
    socket.user = user;
    socket.userId = user._id.toString();

    console.log(
      `Socket authenticated for user: ${user.username} (${user._id})`
    );
    next();
  } catch (error) {
    console.error("Socket authentication error:", error.message);
    next(new Error(`Authentication error: ${error.message}`));
  }
};
