const mongoose = require("mongoose");

const emailJobSchema = new mongoose.Schema({
  to: {
    type: String,
    required: true,
  },
  subject: {
    type: String,
    required: true,
  },
  text: {
    type: String,
    required: true,
  },
  html: {
    type: String,
    required: true,
  },
  attachments: {
    type: Array,
    default: [],
  },
  status: {
    type: String,
    enum: ["pending", "processing", "completed", "failed"],
    default: "pending",
  },
  attempts: {
    type: Number,
    default: 0,
  },
  error: {
    type: String,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// Retention (PDPA s.9): finished jobs are removed after 30 days
emailJobSchema.index(
  { createdAt: 1 },
  {
    expireAfterSeconds: 30 * 24 * 60 * 60,
    partialFilterExpression: { status: { $in: ["completed", "failed"] } },
  },
);

// Don't compile model here
module.exports = emailJobSchema;
