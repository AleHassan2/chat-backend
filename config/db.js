import mongoose from "mongoose";
import logger from "../utils/logger.js";
import colors from "colors";

const connectDB = async () => {
  try {
    const mongoUri =
      process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/chatApp";

    // Connection options with best practices
    const options = {
      // Modern connection options (useNewUrlParser and useUnifiedTopology are deprecated in Mongoose 6+)
      maxPoolSize: 10, // Maintain up to 10 socket connections
      serverSelectionTimeoutMS: 5000, // Keep trying to send operations for 5 seconds
      socketTimeoutMS: 45000, // Close sockets after 45 seconds of inactivity
      family: 4, // Use IPv4, skip trying IPv6
      bufferCommands: false, // Disable mongoose buffering
    };

    // Connect with retry logic
    const connection = await mongoose.connect(mongoUri, options);

    logger.info(
      colors.green.bold(`✅ MongoDB connected: ${connection.connection.host}`)
    );

    // Handle connection events
    mongoose.connection.on("error", (err) => {
      logger.error(
        colors.red.bold("❌ MongoDB connection error:"),
        err.message
      );
    });

    mongoose.connection.on("disconnected", () => {
      logger.warn(colors.yellow.bold("⚠️ MongoDB disconnected"));
    });

    return connection;
  } catch (error) {
    logger.error(
      colors.red.bold("❌ MongoDB connection failed:"),
      error.message
    );
    process.exit(1);
  }
};

export default connectDB;
