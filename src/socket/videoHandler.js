import { v4 as uuidv4 } from "uuid";
import VideoCall from "../models/VideoCall.js";
import { getSocketByUserId } from "./socketServer.js";

export const handleVideoCall = (socket, io, connectedUsers, activeRooms) => {
  const userId = socket.user._id.toString();

  // Initiate a video call
  socket.on("initiate_call", async ({ recipientId, callType = "video" }) => {
    try {
      console.log(`Call initiated by ${userId} to ${recipientId}`);

      // Validate recipient exists and is online
      const recipientConnection = connectedUsers.get(recipientId);
      if (!recipientConnection) {
        return socket.emit("call_failed", {
          error: "User is not available",
          recipientId,
        });
      }

      // Create call room ID
      const roomId = uuidv4();

      // Save call to database
      const videoCall = await VideoCall.create({
        caller: userId,
        recipient: recipientId,
        roomId,
        callType,
        status: "ringing",
      });

      // Store room info
      activeRooms.set(roomId, {
        callId: videoCall._id,
        participants: [userId],
        type: callType,
        status: "ringing",
        createdAt: new Date(),
        createdBy: userId,
      });

      // Emit incoming call to recipient
      io.to(recipientConnection.socketId).emit("incoming_call", {
        callId: videoCall._id.toString(),
        roomId,
        caller: {
          id: userId,
          username: socket.user.username,
          fullName: socket.user.fullName,
          profilePic: socket.user.profilePic,
        },
        callType,
        timestamp: new Date(),
      });

      // Emit call initiated to caller
      socket.emit("call_initiated", {
        callId: videoCall._id.toString(),
        roomId,
        recipientId,
        callType,
      });

      // Set timeout for call (30 seconds)
      setTimeout(async () => {
        const room = activeRooms.get(roomId);
        if (room && room.status === "ringing") {
          // Call timed out
          await VideoCall.findByIdAndUpdate(videoCall._id, {
            status: "missed",
            endedAt: new Date(),
          });

          // Notify both users
          socket.emit("call_timeout", {
            callId: videoCall._id.toString(),
            roomId,
          });
          io.to(recipientConnection.socketId).emit("call_missed", {
            callId: videoCall._id.toString(),
            roomId,
          });

          // Clean up room
          activeRooms.delete(roomId);
        }
      }, 30000);
    } catch (error) {
      console.error("Error initiating call:", error);
      socket.emit("call_failed", { error: "Failed to initiate call" });
    }
  });

  // Accept incoming call
  socket.on("accept_call", async ({ callId, roomId }) => {
    try {
      console.log(`Call ${callId} accepted by ${userId}`);

      const room = activeRooms.get(roomId);
      if (!room) {
        return socket.emit("call_error", { error: "Call room not found" });
      }

      // Update call in database
      await VideoCall.findByIdAndUpdate(callId, {
        status: "active",
        startedAt: new Date(),
      });

      // Update room status
      room.status = "active";
      room.participants.push(userId);

      // Join both users to the room
      socket.join(roomId);

      const callerConnection = connectedUsers.get(room.createdBy);
      if (callerConnection) {
        io.sockets.sockets.get(callerConnection.socketId)?.join(roomId);
      }

      // Notify caller that call was accepted
      io.to(roomId).emit("call_accepted", {
        callId,
        roomId,
        participants: room.participants,
      });

      console.log(
        `Call ${callId} is now active with participants:`,
        room.participants
      );
    } catch (error) {
      console.error("Error accepting call:", error);
      socket.emit("call_error", { error: "Failed to accept call" });
    }
  });

  // Reject incoming call
  socket.on("reject_call", async ({ callId, roomId }) => {
    try {
      console.log(`Call ${callId} rejected by ${userId}`);

      const room = activeRooms.get(roomId);
      if (!room) {
        return socket.emit("call_error", { error: "Call room not found" });
      }

      // Update call in database
      await VideoCall.findByIdAndUpdate(callId, {
        status: "rejected",
        endedAt: new Date(),
      });

      // Notify caller
      const callerConnection = connectedUsers.get(room.createdBy);
      if (callerConnection) {
        io.to(callerConnection.socketId).emit("call_rejected", {
          callId,
          roomId,
        });
      }

      // Clean up room
      activeRooms.delete(roomId);
    } catch (error) {
      console.error("Error rejecting call:", error);
      socket.emit("call_error", { error: "Failed to reject call" });
    }
  });

  // End active call
  socket.on("end_call", async ({ callId, roomId }) => {
    try {
      console.log(`Call ${callId} ended by ${userId}`);

      const room = activeRooms.get(roomId);
      if (!room) {
        return socket.emit("call_error", { error: "Call room not found" });
      }

      // Update call in database
      await VideoCall.findByIdAndUpdate(callId, {
        status: "ended",
        endedAt: new Date(),
      });

      // Notify all participants
      io.to(roomId).emit("call_ended", {
        callId,
        roomId,
        endedBy: userId,
      });

      // Clean up room
      activeRooms.delete(roomId);
    } catch (error) {
      console.error("Error ending call:", error);
      socket.emit("call_error", { error: "Failed to end call" });
    }
  });

  // WebRTC signaling events
  socket.on("webrtc_offer", ({ roomId, offer, targetId }) => {
    console.log(`WebRTC offer from ${userId} to ${targetId} in room ${roomId}`);

    if (targetId) {
      const targetConnection = connectedUsers.get(targetId);
      if (targetConnection) {
        io.to(targetConnection.socketId).emit("webrtc_offer", {
          offer,
          senderId: userId,
          roomId,
        });
      }
    } else {
      // Broadcast to room (excluding sender)
      socket.to(roomId).emit("webrtc_offer", {
        offer,
        senderId: userId,
        roomId,
      });
    }
  });

  socket.on("webrtc_answer", ({ roomId, answer, targetId }) => {
    console.log(
      `WebRTC answer from ${userId} to ${targetId} in room ${roomId}`
    );

    if (targetId) {
      const targetConnection = connectedUsers.get(targetId);
      if (targetConnection) {
        io.to(targetConnection.socketId).emit("webrtc_answer", {
          answer,
          senderId: userId,
          roomId,
        });
      }
    } else {
      socket.to(roomId).emit("webrtc_answer", {
        answer,
        senderId: userId,
        roomId,
      });
    }
  });

  socket.on("webrtc_ice_candidate", ({ roomId, candidate, targetId }) => {
    if (targetId) {
      const targetConnection = connectedUsers.get(targetId);
      if (targetConnection) {
        io.to(targetConnection.socketId).emit("webrtc_ice_candidate", {
          candidate,
          senderId: userId,
          roomId,
        });
      }
    } else {
      socket.to(roomId).emit("webrtc_ice_candidate", {
        candidate,
        senderId: userId,
        roomId,
      });
    }
  });

  // Handle media controls during call
  socket.on("toggle_media", ({ roomId, mediaType, enabled }) => {
    socket.to(roomId).emit("participant_media_changed", {
      userId,
      mediaType, // 'video' or 'audio'
      enabled,
    });
  });

  // Handle screen sharing
  socket.on("start_screen_share", ({ roomId }) => {
    socket.to(roomId).emit("screen_share_started", {
      userId,
      userName: socket.user.fullName,
    });
  });

  socket.on("stop_screen_share", ({ roomId }) => {
    socket.to(roomId).emit("screen_share_stopped", {
      userId,
    });
  });
};
