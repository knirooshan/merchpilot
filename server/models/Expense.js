const mongoose = require("mongoose");

const expenseSchema = new mongoose.Schema(
  {
    description: { type: String, required: true },
    amount: { type: Number, required: true },
    taxAmount: { type: Number, default: 0 },
    supplierTaxNumber: { type: String, default: "" },
    category: { type: String, required: true },
    status: {
      type: String,
      enum: ["active", "deleted"],
      default: "active",
    },
    date: { type: Date, default: Date.now },
    vendor: { type: mongoose.Schema.Types.ObjectId, ref: "Vendor" },
    paymentMethod: {
      type: String,
      enum: ["Cash", "Card", "Bank Transfer", "Cheque", "Other"],
      default: "Cash",
    },
    reference: { type: String },
    notes: { type: String },
    attachmentUrl: { type: String },
    editHistory: [
      {
        editedAt: { type: Date, default: Date.now },
        editedBy: { type: String },
        reason: { type: String },
      },
    ],
  },
  {
    timestamps: true,
  }
);

// Don't compile model here
module.exports = expenseSchema;
