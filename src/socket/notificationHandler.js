import { getSocketByUserId } from "./socketServer.js";

export const handleNotifications = (socket, io, connectedUsers) => {
  const userId = socket.user._id.toString();

  // Send real-time notification to specific user
  socket.on("send_notification", ({ recipientId, notification }) => {
    try {
      const recipientSocket = getSocketByUserId(recipientId, connectedUsers);
      if (recipientSocket) {
        io.to(recipientSocket).emit("new_notification", {
          ...notification,
          senderId: userId,
          senderName: socket.user.fullName,
          senderProfilePic: socket.user.profilePic,
          timestamp: new Date(),
        });
      }
    } catch (error) {
      console.error("Error sending notification:", error);
    }
  });

  // Handle friend request notifications
  socket.on("friend_request_sent", ({ recipientId, requestId }) => {
    try {
      const recipientSocket = getSocketByUserId(recipientId, connectedUsers);
      if (recipientSocket) {
        io.to(recipientSocket).emit("new_friend_request", {
          requestId,
          sender: {
            id: userId,
            username: socket.user.username,
            fullName: socket.user.fullName,
            profilePic: socket.user.profilePic,
          },
          timestamp: new Date(),
        });
      }
    } catch (error) {
      console.error("Error sending friend request notification:", error);
    }
  });

  // Handle friend request acceptance notifications
  socket.on("friend_request_accepted", ({ senderId, requestId }) => {
    try {
      const senderSocket = getSocketByUserId(senderId, connectedUsers);
      if (senderSocket) {
        io.to(senderSocket).emit("friend_request_accepted_notification", {
          requestId,
          accepter: {
            id: userId,
            username: socket.user.username,
            fullName: socket.user.fullName,
            profilePic: socket.user.profilePic,
          },
          timestamp: new Date(),
        });
      }
    } catch (error) {
      console.error(
        "Error sending friend request acceptance notification:",
        error
      );
    }
  });

  // Handle message notifications (for real-time message alerts)
  socket.on("message_sent", ({ recipientId, messageData }) => {
    try {
      const recipientSocket = getSocketByUserId(recipientId, connectedUsers);
      if (recipientSocket) {
        io.to(recipientSocket).emit("new_message_notification", {
          messageId: messageData.id,
          senderId: userId,
          senderName: socket.user.fullName,
          senderProfilePic: socket.user.profilePic,
          messagePreview: messageData.text?.substring(0, 50) || "Sent a file",
          channelId: messageData.channel_id,
          timestamp: new Date(),
        });
      }
    } catch (error) {
      console.error("Error sending message notification:", error);
    }
  });

  // Handle general app notifications
  socket.on("app_notification", ({ recipientIds, notification }) => {
    try {
      recipientIds.forEach((recipientId) => {
        const recipientSocket = getSocketByUserId(recipientId, connectedUsers);
        if (recipientSocket) {
          io.to(recipientSocket).emit("app_notification", {
            ...notification,
            senderId: userId,
            timestamp: new Date(),
          });
        }
      });
    } catch (error) {
      console.error("Error sending app notification:", error);
    }
  });

  // Handle user activity notifications (optional)
  socket.on("user_activity", ({ activity, data }) => {
    try {
      // Emit to user's friends about their activity
      if (socket.user.friends && socket.user.friends.length > 0) {
        socket.user.friends.forEach((friendId) => {
          const friendSocket = getSocketByUserId(
            friendId.toString(),
            connectedUsers
          );
          if (friendSocket) {
            io.to(friendSocket).emit("friend_activity", {
              userId,
              username: socket.user.username,
              fullName: socket.user.fullName,
              profilePic: socket.user.profilePic,
              activity,
              data,
              timestamp: new Date(),
            });
          }
        });
      }
    } catch (error) {
      console.error("Error broadcasting user activity:", error);
    }
  });

  // Mark notifications as read
  socket.on("mark_notifications_read", ({ notificationIds }) => {
    try {
      // You can implement database update here to mark notifications as read
      socket.emit("notifications_marked_read", {
        notificationIds,
        timestamp: new Date(),
      });
    } catch (error) {
      console.error("Error marking notifications as read:", error);
    }
  });
};
