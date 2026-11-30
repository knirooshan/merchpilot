const mongoose = require("mongoose");

const supplierPaymentSchema = new mongoose.Schema(
  {
    grn: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "GoodsReceivedNote",
      default: null,
    },
    purchaseOrder: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PurchaseOrder",
      default: null,
    },
    vendor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Vendor",
      required: true,
    },
    amount: { type: Number, required: true, min: 0.01 },
    date: { type: Date, default: Date.now },
    method: {
      type: String,
      required: true,
      enum: ["Cash", "Card", "Bank Transfer", "Cheque", "Other"],
      default: "Bank Transfer",
    },
    reference: { type: String },
    notes: { type: String },
    status: {
      type: String,
      enum: ["active", "deleted"],
      default: "active",
    },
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
  },
);

supplierPaymentSchema.pre("validate", function (next) {
  if (!this.grn && !this.purchaseOrder) {
    this.invalidate(
      "purchaseOrder",
      "Either a GRN or a Purchase Order is required for a supplier payment",
    );
  }
  next();
});

// Don't compile model here
module.exports = supplierPaymentSchema;
