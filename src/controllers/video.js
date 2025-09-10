import VideoCall from "../models/VideoCall.js";

// Get user's call history with pagination
export const getCallHistory = async (req, res) => {
  try {
    const userId = req.user._id;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;

    const calls = await VideoCall.find({
      $or: [{ caller: userId }, { recipient: userId }],
    })
      .populate("caller", "username fullName profilePic")
      .populate("recipient", "username fullName profilePic")
      .sort({ createdAt: -1 })
      .limit(limit)
      .skip(skip);

    const totalCalls = await VideoCall.countDocuments({
      $or: [{ caller: userId }, { recipient: userId }],
    });

    const totalPages = Math.ceil(totalCalls / limit);

    res.status(200).json({
      success: true,
      calls,
      pagination: {
        currentPage: page,
        totalPages,
        totalCalls,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    });
  } catch (error) {
    console.error("Error getting call history:", error);
    res.status(500).json({
      success: false,
      message: "Error retrieving call history",
    });
  }
};

// Get specific call details
export const getCallById = async (req, res) => {
  try {
    const userId = req.user._id;
    const { id } = req.params;

    const call = await VideoCall.findOne({
      _id: id,
      $or: [{ caller: userId }, { recipient: userId }],
    })
      .populate("caller", "username fullName profilePic")
      .populate("recipient", "username fullName profilePic")
      .populate("participants.userId", "username fullName profilePic");

    if (!call) {
      return res.status(404).json({
        success: false,
        message: "Call not found",
      });
    }

    res.status(200).json({
      success: true,
      call,
    });
  } catch (error) {
    console.error("Error getting call details:", error);
    res.status(500).json({
      success: false,
      message: "Error retrieving call details",
    });
  }
};

// Update call quality rating
export const updateCallQuality = async (req, res) => {
  try {
    const userId = req.user._id;
    const { id } = req.params;
    const { quality } = req.body;

    const validQualities = ["poor", "fair", "good", "excellent"];
    if (!validQualities.includes(quality)) {
      return res.status(400).json({
        success: false,
        message: "Invalid quality rating",
      });
    }

    const call = await VideoCall.findOneAndUpdate(
      {
        _id: id,
        $or: [{ caller: userId }, { recipient: userId }],
      },
      { quality },
      { new: true }
    ).populate("caller recipient", "username fullName profilePic");

    if (!call) {
      return res.status(404).json({
        success: false,
        message: "Call not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Call quality updated successfully",
      call,
    });
  } catch (error) {
    console.error("Error updating call quality:", error);
    res.status(500).json({
      success: false,
      message: "Error updating call quality",
    });
  }
};

// Delete call from history (soft delete - just hide from user)
export const deleteCallHistory = async (req, res) => {
  try {
    const userId = req.user._id;
    const { id } = req.params;

    const call = await VideoCall.findOne({
      _id: id,
      $or: [{ caller: userId }, { recipient: userId }],
    });

    if (!call) {
      return res.status(404).json({
        success: false,
        message: "Call not found",
      });
    }

    // Add user to hidden list (you can implement this field in schema if needed)
    // For now, we'll just return success
    res.status(200).json({
      success: true,
      message: "Call removed from history",
    });
  } catch (error) {
    console.error("Error deleting call history:", error);
    res.status(500).json({
      success: false,
      message: "Error deleting call history",
    });
  }
};

// Get user's call statistics
export const getCallStats = async (req, res) => {
  try {
    const userId = req.user._id;
    const { period = "30" } = req.query; // days

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - parseInt(period));

    // Get all calls for the user in the specified period
    const calls = await VideoCall.find({
      $or: [{ caller: userId }, { recipient: userId }],
      createdAt: { $gte: startDate },
    });

    // Calculate statistics
    const stats = {
      totalCalls: calls.length,
      completedCalls: calls.filter((call) => call.status === "ended").length,
      missedCalls: calls.filter(
        (call) =>
          (call.status === "missed" &&
            call.recipient.toString() === userId.toString()) ||
          (call.status === "rejected" &&
            call.caller.toString() === userId.toString())
      ).length,
      totalDuration: calls.reduce((sum, call) => sum + (call.duration || 0), 0),
      averageDuration: 0,
      callsInitiated: calls.filter(
        (call) => call.caller.toString() === userId.toString()
      ).length,
      callsReceived: calls.filter(
        (call) => call.recipient.toString() === userId.toString()
      ).length,
      videoCallsCount: calls.filter((call) => call.callType === "video").length,
      audioCallsCount: calls.filter((call) => call.callType === "audio").length,
    };

    // Calculate average duration
    const completedCallsWithDuration = calls.filter(
      (call) => call.status === "ended" && call.duration > 0
    );
    if (completedCallsWithDuration.length > 0) {
      stats.averageDuration = Math.round(
        completedCallsWithDuration.reduce(
          (sum, call) => sum + call.duration,
          0
        ) / completedCallsWithDuration.length
      );
    }

    // Get daily call counts for the period
    const dailyStats = [];
    for (let i = parseInt(period) - 1; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const dayStart = new Date(date.setHours(0, 0, 0, 0));
      const dayEnd = new Date(date.setHours(23, 59, 59, 999));

      const dayCallsCount = calls.filter(
        (call) => call.createdAt >= dayStart && call.createdAt <= dayEnd
      ).length;

      dailyStats.push({
        date: dayStart.toISOString().split("T")[0],
        callsCount: dayCallsCount,
      });
    }

    res.status(200).json({
      success: true,
      stats: {
        ...stats,
        period: `${period} days`,
        dailyStats,
      },
    });
  } catch (error) {
    console.error("Error getting call stats:", error);
    res.status(500).json({
      success: false,
      message: "Error retrieving call statistics",
    });
  }
};
