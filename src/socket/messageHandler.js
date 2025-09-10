// socket/messageHandler.js
export const handleMessages = (socket, io, connectedUsers) => {
  socket.on("send_message", async ({ recipientId, message }) => {
    const recipientSocket = getSocketByUserId(recipientId, connectedUsers);
    if (recipientSocket) {
      io.to(recipientSocket).emit("new_message", {
        senderId: socket.user._id,
        senderName: socket.user.fullName,
        message,
        timestamp: new Date(),
      });
    }
  });
};
