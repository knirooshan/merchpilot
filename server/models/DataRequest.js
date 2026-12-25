const mongoose = require("mongoose");

// A request from a person about their personal data (access, correction,
// erasure, withdrawal of consent, objection). PDPA Part II, s.13 to s.17:
// answer within 1 month, extendable to 3 months with notice, and keep a
// record of refusals.
const dataRequestSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ["access", "correction", "erasure", "withdrawal", "objection", "other"],
      required: true,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Customer",
      required: false,
    },
    subjectName: { type: String, required: true, trim: true },
    subjectContact: { type: String, trim: true },
    details: { type: String, trim: true },
    receivedAt: { type: Date, required: true, default: Date.now },
    dueAt: { type: Date, required: true },
    extendedDueAt: { type: Date, default: null },
    status: {
      type: String,
      enum: ["open", "completed", "refused"],
      default: "open",
    },
    outcome: { type: String, trim: true },
    completedAt: { type: Date, default: null },
    handledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: false,
    },
  },
  { timestamps: true },
);

dataRequestSchema.index({ status: 1, dueAt: 1 });

// Due one calendar month after the request is received
const oneMonthAfter = (date) => {
  const due = new Date(date);
  due.setMonth(due.getMonth() + 1);
  return due;
};

dataRequestSchema.pre("validate", function () {
  if (!this.dueAt) this.dueAt = oneMonthAfter(this.receivedAt || new Date());
});

dataRequestSchema.statics.oneMonthAfter = oneMonthAfter;

// Don't compile model here
module.exports = dataRequestSchema;
