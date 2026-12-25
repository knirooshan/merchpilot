const mongoose = require("mongoose");

const emailQueueSchema = new mongoose.Schema(
  {
    to: { type: String, required: true },
    subject: { type: String, required: true },
    text: { type: String },
    html: { type: String },
    attachments: { type: Array, default: [] }, // Store attachment metadata/paths
    smtpConfig: { type: Object }, // Optional: specific SMTP settings for this email
    status: {
      type: String,
      enum: ["pending", "processing", "completed", "failed"],
      default: "pending",
    },
    attempts: { type: Number, default: 0 },
    error: { type: String },
    nextAttempt: { type: Date, default: Date.now },
  },
  {
    timestamps: true,
  }
);

// Index for efficient polling
emailQueueSchema.index({ status: 1, nextAttempt: 1 });

// Retention (PDPA s.9): finished jobs are removed 30 days after their last
// update. Pending jobs are kept until they are sent or give up.
emailQueueSchema.index(
  { updatedAt: 1 },
  {
    expireAfterSeconds: 30 * 24 * 60 * 60,
    partialFilterExpression: { status: { $in: ["completed", "failed"] } },
  },
);

module.exports = emailQueueSchema;
