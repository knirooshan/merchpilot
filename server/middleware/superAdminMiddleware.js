const superAdmin = (req, res, next) => {
  if (req.isSuperAdmin && req.user && req.user.role === "admin") {
    return next();
  }
  return res.status(403).json({
    message: "Not authorized as Super Admin",
    code: "FORBIDDEN",
  });
};

module.exports = { superAdmin };
