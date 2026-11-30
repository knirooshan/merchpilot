const mongoose = require("mongoose");

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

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
    payments: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "SupplierPayment",
      },
    ],
    amountPaid: { type: Number, default: 0 },
    balanceDue: { type: Number, default: 0 },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "partially_paid", "paid"],
      default: "unpaid",
    },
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

purchaseOrderSchema.pre("save", function (next) {
  if (this.total !== undefined) {
    this.total = round2(this.total);
    this.amountPaid = round2(this.amountPaid || 0);
    let balance = round2(this.total - this.amountPaid);
    if (balance <= 0.005) {
      balance = 0;
      this.paymentStatus = this.total > 0 ? "paid" : "unpaid";
    } else if (this.amountPaid > 0) {
      this.paymentStatus = "partially_paid";
    } else {
      this.paymentStatus = "unpaid";
    }
    this.balanceDue = Math.max(0, balance);
  }
  next();
});

// Don't compile model here
module.exports = purchaseOrderSchema;
