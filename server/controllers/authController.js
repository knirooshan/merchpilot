const { getTenantModels } = require("../models/tenantModels");
const { generateToken } = require("../utils/authToken");

// @desc    Auth user & get token
// @route   POST /api/auth/login
// @access  Public
const loginUser = async (req, res) => {
  const { email, password } = req.body;

  try {
    const { User } = getTenantModels(req.dbConnection);
    const user = await User.findOne({ email });

    if (user && (await user.matchPassword(password))) {
      res.json({
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        token: generateToken(user, req),
        isSuperAdmin: req.isSuperAdmin || false,
      });
    } else {
      res.status(401).json({ message: "Invalid email or password" });
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Register a new user
// @route   POST /api/auth/register
// @access  Private/Admin
const registerUser = async (req, res) => {
  const { name, email, password } = req.body;

  try {
    const { User } = getTenantModels(req.dbConnection);
    const userExists = await User.findOne({ email });

    if (userExists) {
      return res.status(400).json({ message: "User already exists" });
    }

    const user = await User.create({
      name,
      email,
      password,
      role: "admin",
    });

    if (user) {
      res.status(201).json({
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        token: generateToken(user, req),
      });
    } else {
      res.status(400).json({ message: "Invalid user data" });
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Check if this is first run (no users exist)
// @route   GET /api/first-run/check
// @access  Public
const checkFirstRun = async (req, res) => {
  try {
    const { User } = getTenantModels(req.dbConnection);
    const userCount = await User.countDocuments();
    res.json({ isFirstRun: userCount === 0 });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Setup first admin user
// @route   POST /api/first-run/setup
// @access  Public (only works if no users exist)
const setupFirstUser = async (req, res) => {
  const { name, email, password } = req.body;

  try {
    const { User } = getTenantModels(req.dbConnection);
    // Check if any users exist
    const userCount = await User.countDocuments();
    if (userCount > 0) {
      return res.status(403).json({ message: "Setup already completed" });
    }

    // Create first admin user
    const user = await User.create({
      name,
      email,
      password,
      role: "admin",
    });

    if (user) {
      res.status(201).json({
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        token: generateToken(user, req),
        isSuperAdmin: req.isSuperAdmin || false,
      });
    } else {
      res.status(400).json({ message: "Invalid user data" });
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Logout user
// @route   POST /api/auth/logout
// @access  Private
const logoutUser = async (req, res) => {
  try {
    // Bump tokenVersion so this user's existing tokens stop working
    const { User } = getTenantModels(req.dbConnection);
    await User.updateOne(
      { _id: req.user._id },
      { $inc: { tokenVersion: 1 } },
    );
    res.json({ message: "Logged out successfully" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Verify user token
// @route   GET /api/auth/verify
// @access  Private
const verifyToken = async (req, res) => {
  res.json({
    _id: req.user._id,
    name: req.user.name,
    email: req.user.email,
    role: req.user.role,
  });
};

module.exports = {
  loginUser,
  registerUser,
  checkFirstRun,
  setupFirstUser,
  logoutUser,
  verifyToken,
};
