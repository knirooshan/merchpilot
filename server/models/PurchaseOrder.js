const mongoose = require("mongoose");

const purchaseOrderItemSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
    },
    variantId: {
      type: mongoose.Schema.Types.ObjectId,
    },
    variantTitle: { type: String },
    name: { type: String, required: true },
    sku: { type: String },
    description: { type: String },
    orderedQty: { type: Number, required: true, min: 0 },
    receivedQty: { type: Number, default: 0, min: 0 },
    unitCost: { type: Number, required: true, min: 0 },
    taxRate: { type: Number, default: 0, min: 0 },
    taxAmount: { type: Number, default: 0 },
    total: { type: Number, required: true },
  },
  { _id: true },
);

const purchaseOrderSchema = new mongoose.Schema(
  {
    poNumber: { type: String, unique: true },
    vendor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Vendor",
      required: true,
    },
    vendorInfo: {
      name: String,
      email: String,
      phone: String,
      address: String,
      contactPerson: String,
    },
    poDate: { type: Date, default: Date.now },
    expectedDate: { type: Date },
    reference: { type: String },
    items: [purchaseOrderItemSchema],
    subtotal: { type: Number, required: true, default: 0 },
    tax: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    shippingCost: { type: Number, default: 0 },
    total: { type: Number, required: true, default: 0 },
    status: {
      type: String,
      enum: [
        "draft",
        "sent",
        "partially_received",
        "received",
        "cancelled",
        "deleted",
      ],
      default: "draft",
    },
    notes: { type: String },
    terms: { type: String },
    currency: {
      code: { type: String },
      symbol: { type: String },
      position: { type: String, default: "before", enum: ["before", "after"] },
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

// Don't compile model here
module.exports = purchaseOrderSchema;
