import { io } from "../../server.js";
import FriendRequest from "../models/FriendRequest.js";
import User from "../models/User.js";
import { connectedUsers } from "../socket/socketServer.js";

export async function getRecommendedUsers(req, res) {
  try {
    const currentUserId = req.user.id;
    const currentUser = req.user;
    const recommendedUsers = await User.find({
      $and: [
        { _id: { $ne: currentUserId } }, // exclude current user
        { _id: { $nin: currentUser.friends } }, // exclude current user friends (fixed typo)
        { isOnBoarded: true },
      ],
    }).limit(20); // Add limit for better performance

    res.status(200).json({ success: true, recommendedUsers });
  } catch (error) {
    console.error("Error getting recommended users:", error);
    res
      .status(500)
      .json({ success: false, message: "Error getting recommended users" });
  }
}

export async function getFriends(req, res) {
  try {
    const userId = req.user.id; // Use req.user.id instead of req.body.id
    const user = await User.findById(userId)
      .select("friends")
      .populate("friends", "-password");

    // Add online status to friends
    const friendsWithStatus = user.friends.map((friend) => {
      const isOnline = connectedUsers.has(friend._id.toString());
      const connection = connectedUsers.get(friend._id.toString());

      return {
        ...friend.toObject(),
        isOnline,
        status: connection?.status || "offline",
        lastSeen: connection?.joinedAt || null,
      };
    });

    res.status(200).json({
      success: true,
      friends: friendsWithStatus,
    });
  } catch (error) {
    console.error("Error getting friends:", error);
    res.status(500).json({ success: false, message: "Error getting friends" });
  }
}

export async function sendFriendRequest(req, res) {
  try {
    const userId = req.user.id;
    const { id } = req.params;

    // prevent sending req to self
    if (userId === id) {
      return res.status(400).json({
        success: false,
        message: "You cannot send a friend request to yourself.",
      });
    }

    const recipient = await User.findById(id);
    if (!recipient) {
      return res.status(404).json({
        success: false,
        message: "Recipient not found.",
      });
    }

    if (recipient.friends.includes(userId)) {
      return res.status(400).json({
        success: false,
        message: "You are already friends with this user.",
      });
    }

    // Check if the friend request already exists
    const existingRequest = await FriendRequest.findOne({
      $or: [
        { sender: userId, recipient: id },
        { sender: id, recipient: userId },
      ],
    });

    if (existingRequest) {
      return res.status(400).json({
        success: false,
        message: "Friend request already exists between you and this user.",
      });
    }

    // Create a new friend request
    const friendRequest = await FriendRequest.create({
      sender: userId,
      recipient: id,
    });

    // Send real-time notification via Socket.io
    const recipientConnection = connectedUsers.get(id);
    if (recipientConnection && io) {
      io.to(recipientConnection.socketId).emit("new_friend_request", {
        requestId: friendRequest._id.toString(),
        sender: {
          id: userId,
          username: req.user.username,
          fullName: req.user.fullName,
          profilePic: req.user.profilePic,
        },
        timestamp: new Date(),
      });
    }

    res.status(201).json({ success: true, friendRequest });
  } catch (error) {
    console.error("Error sending friend request:", error);
    res
      .status(500)
      .json({ success: false, message: "Error sending friend request" });
  }
}

export async function acceptFriendRequest(req, res) {
  try {
    const userId = req.user.id;
    const { id } = req.params;

    // Check if the friend request exists
    const friendRequest = await FriendRequest.findById(id).populate(
      "sender",
      "username fullName profilePic"
    );

    if (!friendRequest) {
      return res.status(404).json({
        success: false,
        message: "Friend request not found.",
      });
    }

    // verify current user is the recipient
    if (friendRequest.recipient.toString() !== userId) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to accept this friend request.",
      });
    }

    friendRequest.status = "accepted";
    await friendRequest.save();

    // Add each other to friends list
    await User.findByIdAndUpdate(friendRequest.sender._id, {
      $addToSet: { friends: friendRequest.recipient },
    });
    await User.findByIdAndUpdate(friendRequest.recipient, {
      $addToSet: { friends: friendRequest.sender._id },
    });

    // Send real-time notification to sender via Socket.io
    const senderConnection = connectedUsers.get(
      friendRequest.sender._id.toString()
    );
    if (senderConnection && io) {
      io.to(senderConnection.socketId).emit(
        "friend_request_accepted_notification",
        {
          requestId: friendRequest._id.toString(),
          accepter: {
            id: userId,
            username: req.user.username,
            fullName: req.user.fullName,
            profilePic: req.user.profilePic,
          },
          timestamp: new Date(),
        }
      );

      // Also emit friend status update
      io.to(senderConnection.socketId).emit("friend_added", {
        friend: {
          id: userId,
          username: req.user.username,
          fullName: req.user.fullName,
          profilePic: req.user.profilePic,
          isOnline: true,
          status: "online",
        },
      });
    }

    res
      .status(200)
      .json({ success: true, message: "Friend request accepted." });
  } catch (error) {
    console.error("Error accepting friend request:", error);
    res
      .status(500)
      .json({ success: false, message: "Error accepting friend request" });
  }
}

export async function getFriendRequests(req, res) {
  try {
    const userId = req.user.id;
    const friendRequests = await FriendRequest.find({
      recipient: userId,
      status: "pending",
    }).populate("sender", "-password");

    const acceptedFriendRequests = await FriendRequest.find({
      sender: userId,
      status: "accepted",
    }).populate("recipient", "-password");

    res
      .status(200)
      .json({ success: true, friendRequests, acceptedFriendRequests });
  } catch (error) {
    console.error("Error getting friend requests:", error);
    res
      .status(500)
      .json({ success: false, message: "Error getting friend requests" });
  }
}

export async function getOutgoingFriendRequests(req, res) {
  try {
    const userId = req.user.id;
    const outgoingRequests = await FriendRequest.find({
      sender: userId,
      status: "pending",
    }).populate("recipient", "-password");

    res.status(200).json({ success: true, outgoingRequests });
  } catch (error) {
    console.error("Error getting outgoing friend requests:", error);
    res.status(500).json({
      success: false,
      message: "Error getting outgoing friend requests",
    });
  }
}

// New function to get online users (bonus feature)
export async function getOnlineUsers(req, res) {
  try {
    const onlineUserIds = Array.from(connectedUsers.keys());
    const onlineUsers = await User.find({
      _id: { $in: onlineUserIds },
      _id: { $ne: req.user.id }, // Exclude current user
    }).select("username fullName profilePic");

    const onlineUsersWithStatus = onlineUsers.map((user) => {
      const connection = connectedUsers.get(user._id.toString());
      return {
        ...user.toObject(),
        status: connection?.status || "online",
        joinedAt: connection?.joinedAt,
      };
    });

    res.status(200).json({
      success: true,
      onlineUsers: onlineUsersWithStatus,
      count: onlineUsersWithStatus.length,
    });
  } catch (error) {
    console.error("Error getting online users:", error);
    res.status(500).json({
      success: false,
      message: "Error getting online users",
    });
  }
}

// import FriendRequest from "../models/FriendRequest.js";
// import User from "../models/User.js";

// export async function getRecommendedUsers(req, res) {
//   try {
//     const currentUserId = req.user.id;
//     const currentUser = req.user;
//     const recommendedUsers = await User.find({
//       $and: [
//         { _id: { $ne: currentUserId } }, // exclude current user
//         { $id: { $nin: currentUser.friends } }, // exclude current user friends
//         { isOnBoarded: true },
//       ],
//     });
//     res.status(200).json({ success: true, recommendedUsers });
//   } catch (error) {
//     console.error("Error getting recommended users:", error);
//     res
//       .status(500)
//       .json({ success: false, message: "Error getting recommended users" });
//   }
// }
// export async function getFriends(req, res) {
//   try {
//     const user = await User.findById(req.body.id)
//       .select("friends")
//       .populate("friends", "-password");
//     res.status(200).json({ success: true, friends: user.friends });
//   } catch (error) {
//     console.error("Error getting friends:", error);
//     res.status(500).json({ success: false, message: "Error getting friends" });
//   }
// }

// export async function sendFriendRequest(req, res) {
//   try {
//     const userId = req.user.id;
//     const { id } = req.params;
//     // prevent sending req to self
//     if (userId === id) {
//       return res.status(400).json({
//         success: false,
//         message: "You cannot send a friend request to yourself.",
//       });
//     }

//     const recipient = await User.findById(id);
//     if (!recipient) {
//       return res.status(404).json({
//         success: false,
//         message: "Recipient not found.",
//       });
//     }

//     if (recipient.friends.includes(userId)) {
//       return res.status(400).json({
//         success: false,
//         message: "You are already friends with this user.",
//       });
//     }
//     // Check if the friend request already exists
//     const existingRequest = await FriendRequest.findOne({
//       $or: [
//         { sender: userId, recipient: id },
//         { sender: id, recipient: userId },
//       ],
//     });

//     if (existingRequest) {
//       return res.status(400).json({
//         success: false,
//         message: "Friend request already exists between you and this user.",
//       });
//     }

//     // Create a new friend request
//     const friendRequest = await FriendRequest.create({
//       sender: userId,
//       recipient: id,
//     });

//     res.status(201).json({ success: true, friendRequest });
//   } catch (error) {
//     console.error("Error sending friend request:", error);
//     res
//       .status(500)
//       .json({ success: false, message: "Error sending friend request" });
//   }
// }

// export async function acceptFriendRequest(req, res) {
//   try {
//     const userId = req.user.id;
//     const { id } = req.params;

//     // Check if the friend request exists
//     const friendRequest = await FriendRequest.findById(id);

//     if (!friendRequest) {
//       return res.status(404).json({
//         success: false,
//         message: "Friend request not found.",
//       });
//     }

//     // verify current user is the recipient
//     if (friendRequest.recipient.toString() !== userId) {
//       return res.status(403).json({
//         success: false,
//         message: "You are not authorized to accept this friend request.",
//       });
//     }

//     friendRequest.status = "accepted";
//     await friendRequest.save();

//     // Add each other to friends list
//     await User.findByIdAndUpdate(friendRequest.sender, {
//       $addToSet: { friends: friendRequest.recipient },
//     });
//     await User.findByIdAndUpdate(friendRequest.recipient, {
//       $addToSet: { friends: friendRequest.sender },
//     });

//     res
//       .status(200)
//       .json({ success: true, message: "Friend request accepted." });
//   } catch (error) {
//     console.error("Error accepting friend request:", error);
//     res
//       .status(500)
//       .json({ success: false, message: "Error accepting friend request" });
//   }
// }

// export async function getFriendRequests(req, res) {
//   try {
//     const userId = req.user.id;
//     const friendRequests = await FriendRequest.find({
//       recipient: userId,
//       status: "pending",
//     }).populate("sender", "-password");

//     const acceptFriendRequest = await FriendRequest.find({
//       sender: userId,
//       status: "accepted",
//     }).populate("recipient", "-password");

//     res
//       .status(200)
//       .json({ success: true, friendRequests, acceptFriendRequest });
//   } catch (error) {
//     console.error("Error getting friend requests:", error);
//     res
//       .status(500)
//       .json({ success: false, message: "Error getting friend requests" });
//   }
// }

// export async function getOutgoingFriendRequests(req, res) {
//   try {
//     const userId = req.user.id;
//     const outgoingRequests = await FriendRequest.find({
//       sender: userId,
//       status: "pending",
//     }).populate("recipient", "-password");

//     res.status(200).json({ success: true, outgoingRequests });
//   } catch (error) {
//     console.error("Error getting outgoing friend requests:", error);
//     res
//       .status(500)
//       .json({
//         success: false,
//         message: "Error getting outgoing friend requests",
//       });
//   }
// }
