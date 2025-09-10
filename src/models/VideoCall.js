import mongoose from "mongoose";

const videoCallSchema = new mongoose.Schema(
  {
    caller: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    roomId: {
      type: String,
      required: true,
      unique: true,
    },
    callType: {
      type: String,
      enum: ["video", "audio"],
      default: "video",
    },
    status: {
      type: String,
      enum: ["ringing", "active", "ended", "missed", "rejected"],
      default: "ringing",
    },
    startedAt: {
      type: Date,
      default: null,
    },
    endedAt: {
      type: Date,
      default: null,
    },
    duration: {
      type: Number, // in seconds
      default: 0,
    },
    quality: {
      type: String,
      enum: ["poor", "fair", "good", "excellent"],
      default: null,
    },
    participants: [
      {
        userId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User",
        },
        joinedAt: {
          type: Date,
          default: Date.now,
        },
        leftAt: {
          type: Date,
          default: null,
        },
      },
    ],
    metadata: {
      callerDevice: {
        type: String,
        default: "",
      },
      recipientDevice: {
        type: String,
        default: "",
      },
      networkQuality: {
        type: String,
        default: "",
      },
      errors: [
        {
          error: String,
          timestamp: {
            type: Date,
            default: Date.now,
          },
        },
      ],
    },
  },
  {
    timestamps: true,
  }
);

// Calculate call duration before saving
videoCallSchema.pre("save", function (next) {
  if (this.startedAt && this.endedAt) {
    this.duration = Math.floor((this.endedAt - this.startedAt) / 1000);
  }
  next();
});

// Index for better query performance
videoCallSchema.index({ caller: 1, createdAt: -1 });
videoCallSchema.index({ recipient: 1, createdAt: -1 });
videoCallSchema.index({ roomId: 1 });

const VideoCall = mongoose.model("VideoCall", videoCallSchema);

export default VideoCall;
