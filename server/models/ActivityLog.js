const mongoose = require("mongoose");

const activityLogSchema = mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: false,
    },
    action: {
      type: String,
      required: true,
    },
    collectionName: {
      type: String,
      required: false,
    },
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      required: false,
    },
    changes: {
      type: Object,
      required: false,
    },
    method: {
      type: String,
      required: false,
    },
    url: {
      type: String,
      required: false,
    },
    ip: {
      type: String,
      required: false,
    },
    userAgent: {
      type: String,
      required: false,
    },
    body: {
      type: Object,
      required: false,
    },
    query: {
      type: Object,
      required: false,
    },
    params: {
      type: Object,
      required: false,
    },
  },
  {
    timestamps: true,
  }
);

// Retention (PDPA s.9): logs hold IP addresses, user agents and record
// snapshots, so they expire. Default 2 years; set ACTIVITY_LOG_RETENTION_DAYS.
const retentionDays =
  Number(process.env.ACTIVITY_LOG_RETENTION_DAYS) > 0
    ? Number(process.env.ACTIVITY_LOG_RETENTION_DAYS)
    : 730;
activityLogSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: retentionDays * 24 * 60 * 60 },
);

// Don't compile model here
module.exports = activityLogSchema;
