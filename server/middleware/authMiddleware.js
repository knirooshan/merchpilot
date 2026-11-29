const jwt = require("jsonwebtoken");
const { getTenantModels } = require("../models/tenantModels");
const { setContext } = require("../utils/requestContext");

const protect = async (req, res, next) => {
  if (
    !req.headers.authorization ||
    !req.headers.authorization.startsWith("Bearer")
  ) {
    return res
      .status(401)
      .json({ message: "Not authorized, no token", code: "NO_TOKEN" });
  }

  try {
    const token = req.headers.authorization.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const { User } = getTenantModels(req.dbConnection);
    req.user = await User.findById(decoded.id).select("-password");
    if (!req.user) {
      return res.status(401).json({
        message: "Not authorized, user not found",
        code: "INVALID_TOKEN",
      });
    }

    setContext("user", req.user);
    return next();
  } catch (error) {
    console.error(error);
    return res.status(401).json({
      message: "Not authorized, token failed",
      code: "INVALID_TOKEN",
    });
  }
};

/**
 * Role-based authorization middleware factory.
 * Usage: authorize("admin") or authorize("admin", "manager")
 */
const authorize = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res
        .status(401)
        .json({ message: "Not authorized, no user", code: "NO_USER" });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        message: "Forbidden: insufficient permissions",
        code: "FORBIDDEN",
      });
    }

    return next();
  };
};

const admin = authorize("admin");

module.exports = { protect, admin, authorize };
