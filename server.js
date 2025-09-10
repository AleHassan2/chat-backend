import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import dotenv from "dotenv";
import authRoutes from "./src/routes/auth.js";
import userRoutes from "./src/routes/user.js";
import chatRoutes from "./src/routes/chat.js";
import videoRoutes from "./src/routes/video.js";
import logger from "./utils/logger.js";
import colors from "colors";
import connectDB from "./config/db.js";
import helmet from "helmet";
import compression from "compression";
import cors from "cors";
import rateLimit from "express-rate-limit";
import cookieParser from "cookie-parser";
import { initializeSocketServer } from "./src/socket/socketServer.js";

dotenv.config();

const app = express();
const server = createServer(app);

app.use(express.json());
app.use(cookieParser());
const PORT = process.env.PORT || 5001;
const NODE_ENV = process.env.NODE_ENV || "development";

// Security middleware
app.use(
  helmet({
    contentSecurityPolicy: NODE_ENV === "production",
  })
);

// CORS configuration
const corsOrigins =
  NODE_ENV === "production"
    ? process.env.CLIENT_URL?.split(",") || []
    : ["http://localhost:3000", "http://localhost:5173"];

app.use(
  cors({
    origin: corsOrigins,
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

// Initialize Socket.IO with same CORS settings
const io = new Server(server, {
  cors: {
    origin: corsOrigins,
    methods: ["GET", "POST"],
    credentials: true,
  },
  transports: ["websocket", "polling"],
});

// Initialize Socket.IO handlers
initializeSocketServer(io);

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: NODE_ENV === "production" ? 100 : 1000, // requests per window
  message: {
    error: "Too many requests from this IP, please try again later.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use(limiter);

// Compression middleware
app.use(compression());

// Request logging middleware
app.use((req, res, next) => {
  logger.info(`${req.method} ${req.path} - ${req.ip}`);
  next();
});

// Health check endpoint
app.get("/health", (req, res) => {
  res.status(200).json({
    status: "OK",
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: NODE_ENV,
  });
});

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/chat", chatRoutes);
app.use("/api/video", videoRoutes);

// 404 handler
app.use("*", (req, res) => {
  res.status(404).json({
    success: false,
    message: `Route ${req.originalUrl} not found`,
  });
});

// Global error handler
app.use((err, req, res, next) => {
  logger.error("Unhandled error:", {
    error: err.message,
    stack: err.stack,
    url: req.originalUrl,
    method: req.method,
    ip: req.ip,
  });

  res.status(err.status || 500).json({
    success: false,
    message: NODE_ENV === "production" ? "Internal server error" : err.message,
    ...(NODE_ENV === "development" && { stack: err.stack }),
  });
});

// Graceful shutdown handling
const startServer = async () => {
  try {
    // Connect to database first
    await connectDB();

    server.listen(PORT, () => {
      logger.info(
        colors.yellow.bold(`🚀 Server ready at http://localhost:${PORT}`)
      );
      logger.info(colors.blue.bold(`Environment: ${NODE_ENV}`));
      logger.info(colors.green.bold(`🔌 Socket.IO server initialized`));
    });

    // Graceful shutdown
    const gracefulShutdown = (signal) => {
      logger.info(`Received ${signal}. Shutting down gracefully...`);

      server.close(() => {
        logger.info("HTTP server closed.");

        // Close Socket.IO server
        io.close(() => {
          logger.info("Socket.IO server closed.");
        });

        // Close database connection
        import("mongoose").then((mongoose) => {
          mongoose.default.connection.close(() => {
            logger.info("MongoDB connection closed.");
            process.exit(0);
          });
        });
      });

      // Force close after timeout
      setTimeout(() => {
        logger.error(
          "Could not close connections in time, forcefully shutting down"
        );
        process.exit(1);
      }, 10000);
    };

    process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
    process.on("SIGINT", () => gracefulShutdown("SIGINT"));
  } catch (error) {
    logger.error("Failed to start server:", error);
    process.exit(1);
  }
};

// Handle unhandled promise rejections
process.on("unhandledRejection", (reason, promise) => {
  logger.error("Unhandled Rejection at:", promise, "reason:", reason);
  process.exit(1);
});

// Handle uncaught exceptions
process.on("uncaughtException", (error) => {
  logger.error("Uncaught Exception:", error);
  process.exit(1);
});

startServer();

// Export io for use in other modules
export { io };
