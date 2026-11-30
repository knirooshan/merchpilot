const mongoose = require("mongoose");

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const grnItemSchema = new mongoose.Schema(
  {
    poItemId: { type: mongoose.Schema.Types.ObjectId },
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
    },
    variantId: { type: mongoose.Schema.Types.ObjectId },
    variantTitle: { type: String },
    name: { type: String, required: true },
    sku: { type: String },
    orderedQty: { type: Number, default: 0, min: 0 },
    receivedQty: { type: Number, required: true, min: 0 },
    unitCost: { type: Number, required: true, min: 0 },
    taxRate: { type: Number, default: 0, min: 0 },
    taxAmount: { type: Number, default: 0 },
    total: { type: Number, required: true },
  },
  { _id: true },
);

const goodsReceivedNoteSchema = new mongoose.Schema(
  {
    grnNumber: { type: String, unique: true },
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
    vendorInfo: {
      name: String,
      email: String,
      phone: String,
      address: String,
      contactPerson: String,
    },
    receivedDate: { type: Date, default: Date.now },
    dueDate: { type: Date },
    supplierInvoiceNumber: { type: String, default: "" },
    items: [grnItemSchema],
    subtotal: { type: Number, required: true, default: 0 },
    tax: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    shippingCost: { type: Number, default: 0 },
    total: { type: Number, required: true, default: 0 },
    status: {
      type: String,
      enum: ["draft", "confirmed", "cancelled", "deleted"],
      default: "draft",
    },
    inventoryApplied: { type: Boolean, default: false },
    payments: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "SupplierPayment",
      },
    ],
    advanceApplied: { type: Number, default: 0 },
    amountPaid: { type: Number, default: 0 },
    balanceDue: { type: Number, default: 0 },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "partially_paid", "paid"],
      default: "unpaid",
    },
    notes: { type: String },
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

goodsReceivedNoteSchema.pre("save", function (next) {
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
module.exports = goodsReceivedNoteSchema;
