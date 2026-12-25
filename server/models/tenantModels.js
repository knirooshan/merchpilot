const ActivityLogSchema = require("./ActivityLog");
const CounterSchema = require("./Counter");
const CustomerSchema = require("./Customer");
const DataRequestSchema = require("./DataRequest");
const EmailJobSchema = require("./EmailJob");
const ExpenseSchema = require("./Expense");
const InvoiceSchema = require("./Invoice");
const DeliverySchema = require("./Delivery");
const MediaSchema = require("./Media");
const OrderSchema = require("./Order");
const PaymentSchema = require("./Payment");
const ProductSchema = require("./Product");
const QuotationSchema = require("./Quotation");
const SettingsSchema = require("./Settings");
const UserSchema = require("./User");
const VendorSchema = require("./Vendor");
const PurchaseOrderSchema = require("./PurchaseOrder");
const GoodsReceivedNoteSchema = require("./GoodsReceivedNote");
const SupplierPaymentSchema = require("./SupplierPayment");
const auditPlugin = require("./plugins/auditPlugin");

// Records about people: audit which fields changed, not their values
[CustomerSchema, UserSchema, VendorSchema, DataRequestSchema].forEach((schema) => {
  schema.plugin(auditPlugin, { fieldsOnly: true });
});

// Apply audit plugin to all other schemas except ActivityLog
[
  EmailJobSchema,
  ExpenseSchema,
  InvoiceSchema,
  DeliverySchema,
  MediaSchema,
  OrderSchema,
  PaymentSchema,
  ProductSchema,
  QuotationSchema,
  SettingsSchema,
  PurchaseOrderSchema,
  GoodsReceivedNoteSchema,
  SupplierPaymentSchema,
].forEach((schema) => {
  schema.plugin(auditPlugin);
});

const getTenantModels = (connection) => {
  if (!connection) return null;

  return {
    ActivityLog:
      connection.models.ActivityLog ||
      connection.model("ActivityLog", ActivityLogSchema),
    Counter:
      connection.models.Counter || connection.model("Counter", CounterSchema),
    Customer:
      connection.models.Customer ||
      connection.model("Customer", CustomerSchema),
    DataRequest:
      connection.models.DataRequest ||
      connection.model("DataRequest", DataRequestSchema),
    EmailJob:
      connection.models.EmailJob ||
      connection.model("EmailJob", EmailJobSchema),
    Expense:
      connection.models.Expense || connection.model("Expense", ExpenseSchema),
    Invoice:
      connection.models.Invoice || connection.model("Invoice", InvoiceSchema),
    Delivery:
      connection.models.Delivery || connection.model("Delivery", DeliverySchema),
    Media: connection.models.Media || connection.model("Media", MediaSchema),
    Order: connection.models.Order || connection.model("Order", OrderSchema),
    Payment:
      connection.models.Payment || connection.model("Payment", PaymentSchema),
    Product:
      connection.models.Product || connection.model("Product", ProductSchema),
    Quotation:
      connection.models.Quotation ||
      connection.model("Quotation", QuotationSchema),
    Settings:
      connection.models.Settings ||
      connection.model("Settings", SettingsSchema),
    User: connection.models.User || connection.model("User", UserSchema),
    Vendor:
      connection.models.Vendor || connection.model("Vendor", VendorSchema),
    PurchaseOrder:
      connection.models.PurchaseOrder ||
      connection.model("PurchaseOrder", PurchaseOrderSchema),
    GoodsReceivedNote:
      connection.models.GoodsReceivedNote ||
      connection.model("GoodsReceivedNote", GoodsReceivedNoteSchema),
    SupplierPayment:
      connection.models.SupplierPayment ||
      connection.model("SupplierPayment", SupplierPaymentSchema),
  };
};

module.exports = { getTenantModels };
