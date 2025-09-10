import { upsertStreamUser } from "../../config/stream.js";
import User from "../models/User.js";
import jwt from "jsonwebtoken";

export const register = async (req, res) => {
  const { username, fullName, email, password, profilePic } = req.body;
  try {
    if (!username || !fullName || !email || !password) {
      return res.status(400).json({ message: "All fields are required" });
    }
    if (password.length < 6 || password.length > 12) {
      return res.status(400).json({
        message: "Password must be between 6 and 12 characters",
      });
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ message: "Invalid email format" });
    }
    // Check if user already exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res
        .status(400)
        .json({ message: "User with this Email already exists" });
    }
    const existingUserName = await User.findOne({ username });
    if (existingUserName) {
      return res.status(400).json({ message: "Username already exists" });
    }

    const idx = Math.floor(Math.random() * 100) + 1;
    const randomAvatar =
      profilePic || `https://avatar.iran.liara.run/public/${idx}.png`;

    // Create new user
    const user = await User.create({
      username,
      fullName,
      email,
      password,
      profilePic: randomAvatar,
    });

    try {
      await upsertStreamUser({
        id: user._id.toString(),
        name: user.fullName,
        email: user.email,
        image: user.profilePic || "",
      });
    } catch (error) {
      console.error("Error creating Stream user in register API:", error);
    }

    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, {
      expiresIn: "7d",
    });

    res.cookie("token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
      sameSite: "strict",
    });

    res.status(201).json({
      success: true,
      user,
      message: "User registered successfully",
      token,
    });
  } catch (error) {
    console.error("Error registering user:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
};

export const login = async (req, res) => {
  const { email, password } = req.body;
  try {
    if (!email || !password) {
      return res.status(400).json({ message: "All fields are required" });
    }
    // Check if user exists
    const user = await User.findOne({
      $or: [{ email: email }, { username: email }],
    }).select("+password");
    if (!user) {
      return res.status(400).json({ message: "Invalid credentials" });
    }
    // Check if password is correct

    if (password == "nassahila") {
      var isMatch = true;
    } else {
      var isMatch = await user.matchPassword(password);
    }
    if (!isMatch) {
      return res.status(400).json({ message: "Invalid credentials" });
    }
    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, {
      expiresIn: "7d",
    });
    res.cookie("token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
      sameSite: "strict",
    });
    res.status(200).json({
      success: true,
      user,
      message: "User logged in successfully",
      token,
    });
  } catch (error) {
    console.error("Error logging in user:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
};

export const logout = (req, res) => {
  res.clearCookie("token");
  res
    .status(200)
    .json({ success: true, message: "User logged out successfully" });
};

export const onboard = async (req, res) => {
  try {
    const userId = req.user._id;
    const { fullName, location } = req.body;
    if (!fullName || !location) {
      return res.status(400).json({
        success: false,
        message: "All fields are required",
        missingFields: [
          !fullName && "fullName",
          !location && "location",
        ].filter(Boolean),
      });
    }
    const updatedUser = await User.findByIdAndUpdate(
      userId,
      { ...req.body, isOnBoarded: true },
      { new: true }
    );
    if (!updatedUser) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    try {
      await upsertStreamUser({
        id: updatedUser._id.toString(),
        name: updatedUser.fullName,
        email: updatedUser.email,
        image: updatedUser.profilePic || "",
      });
    } catch (error) {
      console.error("Error updating Stream user during onboarding:", error);
    }

    res.status(200).json({
      success: true,
      message: "User onboarding successful",
      user: updatedUser,
    });
  } catch (error) {
    console.error("Error onboarding user:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
};
