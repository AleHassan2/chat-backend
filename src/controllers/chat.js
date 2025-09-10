import { generateStreamToken } from "../../config/stream.js";

export async function getStreamToken(req, res) {
  try {
    const userId = req.user.id;
    const token = generateStreamToken(userId);
    res.status(200).json({ success: true, token });
  } catch (error) {
    console.error("Error getting stream token:", error);
    res
      .status(500)
      .json({ success: false, message: "Error getting stream token" });
  }
}
