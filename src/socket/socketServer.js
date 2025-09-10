import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { handleVideoCall } from "./videoHandler.js";
import { handleNotifications } from "./notificationHandler.js";

// Store connected users
const connectedUsers = new Map();
const activeRooms = new Map();

// Socket.IO middleware for authentication
const authenticateSocket = async (socket, next) => {
  try {
    const token =
      socket.handshake.auth.token ||
      socket.handshake.headers.authorization?.split(" ")[1];

    if (!token) {
      return next(new Error("Authentication error: No token provided"));
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id).select("-password");

    if (!user) {
      return next(new Error("Authentication error: User not found"));
    }

    socket.user = user;
    next();
  } catch (error) {
    console.error("Socket authentication error:", error);
    next(new Error("Authentication error: Invalid token"));
  }
};

export const initializeSocketServer = (io) => {
  // Apply authentication middleware
  io.use(authenticateSocket);

  io.on("connection", (socket) => {
    const userId = socket.user._id.toString();
    const username = socket.user.username;

    console.log(
      `User ${username} (${userId}) connected with socket ID: ${socket.id}`
    );

    // Store user connection
    connectedUsers.set(userId, {
      socketId: socket.id,
      user: socket.user,
      status: "online",
      joinedAt: new Date(),
    });

    // Join user to their personal room for direct messages
    socket.join(`user_${userId}`);

    // Emit user online status to friends
    emitUserStatusToFriends(socket.user, "online", io);

    // Send current online friends list to the connected user
    sendOnlineFriendsToUser(socket, userId);

    // Handle video calling events
    handleVideoCall(socket, io, connectedUsers, activeRooms);

    // Handle notification events
    handleNotifications(socket, io, connectedUsers);

    // Handle user presence events
    socket.on("user_typing", ({ recipientId, isTyping }) => {
      const recipientSocket = getSocketByUserId(recipientId, connectedUsers);
      if (recipientSocket) {
        io.to(recipientSocket).emit("user_typing", {
          senderId: userId,
          senderName: socket.user.fullName,
          isTyping,
        });
      }
    });

    // Handle user status updates
    socket.on("update_status", ({ status }) => {
      const validStatuses = ["online", "away", "busy", "invisible"];
      if (validStatuses.includes(status)) {
        const userConnection = connectedUsers.get(userId);
        if (userConnection) {
          userConnection.status = status;
          emitUserStatusToFriends(socket.user, status, io);
        }
      }
    });

    // Handle custom room joining (for group features later)
    socket.on("join_room", ({ roomId }) => {
      socket.join(roomId);
      socket.emit("room_joined", { roomId });
      console.log(`User ${username} joined room: ${roomId}`);
    });

    socket.on("leave_room", ({ roomId }) => {
      socket.leave(roomId);
      socket.emit("room_left", { roomId });
      console.log(`User ${username} left room: ${roomId}`);
    });

    // Handle disconnection
    socket.on("disconnect", (reason) => {
      console.log(`User ${username} (${userId}) disconnected: ${reason}`);

      // Remove user from connected users
      connectedUsers.delete(userId);

      // Emit user offline status to friends
      emitUserStatusToFriends(socket.user, "offline", io);

      // Clean up any active video rooms
      cleanupUserFromRooms(userId, activeRooms, io);
    });

    // Handle connection errors
    socket.on("error", (error) => {
      console.error(`Socket error for user ${username}:`, error);
    });
  });

  // Emit server stats every 30 seconds (optional monitoring)
  setInterval(() => {
    const stats = {
      connectedUsers: connectedUsers.size,
      activeRooms: activeRooms.size,
      timestamp: new Date(),
    };
    console.log("Server Stats:", stats);
  }, 30000);
};

// Helper function to emit user status to all friends
const emitUserStatusToFriends = async (user, status, io) => {
  try {
    if (!user.friends || user.friends.length === 0) return;

    const statusUpdate = {
      userId: user._id.toString(),
      username: user.username,
      fullName: user.fullName,
      profilePic: user.profilePic,
      status,
      timestamp: new Date(),
    };

    // Emit to each friend who is online
    user.friends.forEach((friendId) => {
      const friendConnection = connectedUsers.get(friendId.toString());
      if (friendConnection) {
        io.to(friendConnection.socketId).emit(
          "friend_status_update",
          statusUpdate
        );
      }
    });
  } catch (error) {
    console.error("Error emitting user status to friends:", error);
  }
};

// Helper function to send online friends list to a user
const sendOnlineFriendsToUser = (socket, userId) => {
  try {
    const user = socket.user;
    if (!user.friends || user.friends.length === 0) return;

    const onlineFriends = user.friends
      .map((friendId) => {
        const friendConnection = connectedUsers.get(friendId.toString());
        if (friendConnection) {
          return {
            userId: friendId.toString(),
            username: friendConnection.user.username,
            fullName: friendConnection.user.fullName,
            profilePic: friendConnection.user.profilePic,
            status: friendConnection.status,
            joinedAt: friendConnection.joinedAt,
          };
        }
        return null;
      })
      .filter(Boolean);

    socket.emit("online_friends", { friends: onlineFriends });
  } catch (error) {
    console.error("Error sending online friends list:", error);
  }
};

// Helper function to get socket ID by user ID
const getSocketByUserId = (userId, connectedUsers) => {
  const userConnection = connectedUsers.get(userId);
  return userConnection ? userConnection.socketId : null;
};

// Helper function to clean up user from all active rooms
const cleanupUserFromRooms = (userId, activeRooms, io) => {
  activeRooms.forEach((room, roomId) => {
    if (room.participants.includes(userId)) {
      room.participants = room.participants.filter((id) => id !== userId);

      // Notify other participants
      room.participants.forEach((participantId) => {
        const participantConnection = connectedUsers.get(participantId);
        if (participantConnection) {
          io.to(participantConnection.socketId).emit("participant_left", {
            roomId,
            userId,
            remainingParticipants: room.participants.length,
          });
        }
      });

      // Remove room if empty
      if (room.participants.length === 0) {
        activeRooms.delete(roomId);
      }
    }
  });
};

// Export helper functions for use in other modules
export {
  connectedUsers,
  activeRooms,
  getSocketByUserId,
  emitUserStatusToFriends,
};
