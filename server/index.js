async function start() {
  // Validate and load all environment variables before anything else
  await require("./config/env");

  const express = require("express");
  const cors = require("cors");

  const { connectCentralDB } = require("./services/connectionManager");
  const tenantMiddleware = require("./middleware/tenantMiddleware");
  const activityLogger = require("./middleware/activityLogger");
  const { contextMiddleware } = require("./utils/requestContext");
  const {
    securityHeaders,
    corsOptionsDelegate,
  } = require("./middleware/securityHeaders");

  const app = express();

  // Trust proxy for correct protocol detection
  app.set("trust proxy", 1);

  // Middleware
  app.disable("x-powered-by");
  app.use(securityHeaders);
  app.use(cors(corsOptionsDelegate));
  // Large enough for base64 PDFs and logos, small enough to limit abuse
  app.use(express.json({ limit: "15mb" }));
  app.use(express.urlencoded({ limit: "15mb", extended: true }));

  app.use(contextMiddleware);
  app.use(tenantMiddleware);
  app.use(activityLogger);

  // Database Connection
  connectCentralDB();

  // Serve static files from uploads directory (via /api/uploads to use existing proxy)
  // Uploaded files may include SVG, which can carry scripts. The sandbox
  // policy stops any script in an upload from running on this origin,
  // where it could read sign-in tokens. Images still display normally.
  app.use(
    "/api/uploads",
    express.static(require("path").join(__dirname, "uploads"), {
      setHeaders: (res) => {
        res.set(
          "Content-Security-Policy",
          "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
        );
        res.set("X-Content-Type-Options", "nosniff");
      },
    })
  );

  // Routes
  app.use("/api/first-run", require("./routes/firstRunRoutes"));
  app.use("/api/setup", require("./routes/setupRoutes"));
  app.use("/api/auth", require("./routes/authRoutes"));
  app.use("/api/users", require("./routes/userRoutes"));
  app.use("/api/settings", require("./routes/settingsRoutes"));
  app.use("/api/dashboard", require("./routes/dashboardRoutes"));
  app.use("/api/products", require("./routes/productRoutes"));
  app.use("/api/customers", require("./routes/customerRoutes"));
  app.use("/api/orders", require("./routes/orderRoutes"));
  app.use("/api/quotations", require("./routes/quotationRoutes"));
  app.use("/api/invoices", require("./routes/invoiceRoutes"));
  app.use("/api/deliveries", require("./routes/deliveryRoutes"));
  app.use("/api/expenses", require("./routes/expenseRoutes"));
  app.use("/api/email", require("./routes/emailRoutes"));
  app.use("/api/reports", require("./routes/reportRoutes"));
  app.use("/api/images", require("./routes/imageRoutes"));
  app.use("/api/pdf", require("./routes/pdfRoutes"));
  app.use("/api/vendors", require("./routes/vendorRoutes"));
  app.use("/api/activity-logs", require("./routes/activityLogRoutes"));
  app.use("/api/payments", require("./routes/paymentRoutes"));
  app.use("/api/purchase-orders", require("./routes/purchaseOrderRoutes"));
  app.use("/api/grns", require("./routes/grnRoutes"));
  app.use("/api/supplier-payments", require("./routes/supplierPaymentRoutes"));
  app.use("/api/tenants", require("./routes/tenantRoutes"));
  app.use("/api/admin/settings", require("./routes/adminSettingsRoutes"));
  app.use("/api/media", require("./routes/mediaRoutes"));
  app.use("/api/data-requests", require("./routes/dataRequestRoutes"));

  // Serve static files from uploads directory
  app.get("/", (req, res) => {
    res.send("Merchpilot API is running");
  });

  const { initQueueProcessor } = require("./services/emailQueueProcessor");

  const PORT = process.env.PORT || 5000;

  // Start email queue processor
  initQueueProcessor();

  // Erase deleted tenants once their grace period ends
  const { initTenantPurge } = require("./services/tenantPurgeService");
  initTenantPurge();

  app.listen(PORT, () => { });
}

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
