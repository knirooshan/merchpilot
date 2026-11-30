const { getTenantModels } = require("../models/tenantModels");
const {
  parseStartOfDay,
  parseEndOfDay,
  getTenantTimezone,
} = require("../utils/dateUtils");
const {
  formatDateYMDInTimezone,
  getSafeTimezone,
} = require("../services/reportingService");
const {
  generateInvoiceNumber,
  generateTaxInvoiceNumber,
  generateCreditNoteNumber,
} = require("../utils/sequenceUtils");

// @desc    Get all invoices (with optional server-side search, filters, and pagination)
// @route   GET /api/invoices
// @access  Private
const getInvoices = async (req, res) => {
  try {
    const { Invoice, Customer } = getTenantModels(req.dbConnection);
    const timezone = getSafeTimezone(await getTenantTimezone(req.dbConnection));
    const startOfToday = parseStartOfDay(
      formatDateYMDInTimezone(new Date(), timezone),
      timezone,
    );

    // Auto-sync past-due finalized invoices to overdue status
    await Invoice.updateMany(
      {
        status: { $in: ["sent", "partially_paid"] },
        invoiceType: { $ne: "proforma" },
        dueDate: { $lt: startOfToday },
      },
      { $set: { status: "overdue" } },
    );

    const {
      search,
      status,
      customer,
      startDate,
      endDate,
      page,
      limit,
      pageNumber,
      pageSize,
      paginate,
    } = req.query;

    const isPaginated =
      page !== undefined ||
      pageNumber !== undefined ||
      limit !== undefined ||
      pageSize !== undefined ||
      paginate === "true";

    // Build filter object
    const filter = { status: { $ne: "deleted" } };

    // Search in invoice number, tax invoice number, notes, customer name, company
    if (search && search.trim()) {
      const searchRegex = { $regex: search.trim(), $options: "i" };

      const matchingCustomers = await Customer.find({
        $or: [
          { firstName: searchRegex },
          { lastName: searchRegex },
          { email: searchRegex },
          { "billing.company": searchRegex },
        ],
      }).select("_id");
      const matchingCustomerIds = matchingCustomers.map((c) => c._id);

      filter.$or = [
        { invoiceNumber: searchRegex },
        { taxInvoiceNumber: searchRegex },
        { notes: searchRegex },
        { customer: { $in: matchingCustomerIds } },
        { "customerInfo.firstName": searchRegex },
        { "customerInfo.lastName": searchRegex },
        { "customerInfo.company": searchRegex },
        { "customerInfo.email": searchRegex },
      ];
    }

    // Filter by status
    if (status && status !== "all") {
      filter.status = status;
    }

    // Filter by customer
    if (customer && customer !== "all") {
      filter.customer = customer;
    }

    // Filter by date range
    if (startDate || endDate) {
      filter.invoiceDate = {};
      if (startDate)
        filter.invoiceDate.$gte = parseStartOfDay(startDate, timezone);
      if (endDate) filter.invoiceDate.$lte = parseEndOfDay(endDate, timezone);
    }

    if (!isPaginated) {
      const invoices = await Invoice.find(filter)
        .populate("customer", "firstName lastName email billing")
        .populate("payments")
        .sort({ createdAt: -1 });
      return res.json(invoices);
    }

    const currentPage = Math.max(1, Number(page || pageNumber) || 1);
    const perPage = Math.max(1, Number(limit || pageSize) || 15);

    const total = await Invoice.countDocuments(filter);
    const invoices = await Invoice.find(filter)
      .populate("customer", "firstName lastName email billing")
      .populate("payments")
      .sort({ createdAt: -1 })
      .limit(perPage)
      .skip((currentPage - 1) * perPage);

    res.json({
      data: invoices,
      total,
      page: currentPage,
      pages: Math.ceil(total / perPage),
      limit: perPage,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get single invoice
// @route   GET /api/invoices/:id
// @access  Private
const getInvoiceById = async (req, res) => {
  try {
    const { Invoice } = getTenantModels(req.dbConnection);
    const invoice = await Invoice.findById(req.params.id)
      .populate("customer")
      .populate("items.product")
      .populate("payments");

    if (invoice) {
      res.json(invoice);
    } else {
      res.status(404).json({ message: "Invoice not found" });
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Create new invoice
// @route   POST /api/invoices
// @access  Private
const createInvoice = async (req, res) => {
  try {
    const { Invoice, Customer, Payment, Settings, Counter, Product } =
      getTenantModels(req.dbConnection);

    let {
      customer,
      customerInfo,
      items,
      subtotal,
      tax,
      discount,
      deliveryCharge,
      deliveryNote,
      total,
      notes,
      terms,
      invoiceDate,
      dueDate,
      deliveryDate,
      paymentMethod,
      status,
      reference,
      placeOfSupply,
      currency,
      exchangeRate,
      invoiceType,
    } = req.body;

    // Check if this is a walk-in customer invoice
    if (customer === "walk-in") {
      // Find or create walk-in customer
      let walkInCustomer = await Customer.findOne({
        email: "walkin@pos.local",
        firstName: "Walk-in",
      });

      if (!walkInCustomer) {
        walkInCustomer = await Customer.create({
          firstName: "Walk-in",
          lastName: "Customer",
          email: "walkin@pos.local",
          billing: {
            first_name: "Walk-in",
            last_name: "Customer",
            phone: "",
          },
        });
      }

      customer = walkInCustomer._id;
    }

    // If customerInfo is not provided, fetch it from the customer record
    if (!customerInfo && customer) {
      const customerDoc = await Customer.findById(customer);
      if (customerDoc) {
        customerInfo = {
          firstName: customerDoc.firstName,
          lastName: customerDoc.lastName,
          company: customerDoc.billing?.company,
          email: customerDoc.email,
          phone: customerDoc.billing?.phone,
          taxNumber: customerDoc.taxNumber,
        };
      }
    }

    // Fetch settings and timezone
    const settings = await Settings.findOne();
    const timezone = getSafeTimezone(await getTenantTimezone(req.dbConnection));
    const resolvedType = invoiceType || "tax";
    const resolvedStatus = status || "draft";

    const invoiceNumber = await generateInvoiceNumber(
      Counter,
      Invoice,
      invoiceDate,
      timezone,
    );

    // Only assign an IRD Tax Invoice Number to finalized non-proforma invoices
    let taxInvoiceNumber = "";
    if (resolvedType !== "proforma" && resolvedStatus !== "draft") {
      taxInvoiceNumber = await generateTaxInvoiceNumber(
        Counter,
        Invoice,
        settings,
        invoiceDate,
        timezone,
      );
    }

    // Default placeOfSupply from settings if not provided
    const resolvedPlaceOfSupply =
      placeOfSupply ||
      settings?.ird?.placeOfSupply ||
      settings?.address?.city ||
      "";

    // Snapshot product costPrice (in base currency) on line items for COGS reporting
    let resolvedItems = Array.isArray(items) ? items : [];
    const productIds = resolvedItems
      .map((it) => it.product)
      .filter(Boolean);
    if (productIds.length > 0) {
      const products = await Product.find({ _id: { $in: productIds } })
        .select("_id costPrice")
        .lean();
      const costMap = {};
      for (const prod of products) {
        costMap[prod._id.toString()] = Number(prod.costPrice) || 0;
      }
      resolvedItems = resolvedItems.map((it) => ({
        ...it,
        costPrice:
          it.costPrice !== undefined && it.costPrice !== null
            ? Number(it.costPrice) || 0
            : costMap[it.product?.toString()] || 0,
      }));
    }

    const invoice = new Invoice({
      invoiceNumber,
      customer,
      customerInfo,
      items: resolvedItems,
      subtotal,
      tax,
      discount,
      deliveryCharge,
      deliveryNote,
      total,
      notes,
      terms,
      invoiceDate,
      dueDate,
      deliveryDate,
      paymentMethod,
      status: resolvedStatus,
      reference,
      taxInvoiceNumber,
      placeOfSupply: resolvedPlaceOfSupply,
      currency: currency?.code ? currency : undefined,
      exchangeRate:
        currency?.code && exchangeRate?.rate ? exchangeRate : undefined,
      invoiceType: resolvedType,
    });

    const createdInvoice = await invoice.save();

    // If invoice status is paid, create a payment record
    if (status === "paid") {
      const payment = new Payment({
        invoice: createdInvoice._id,
        customer: customer,
        amount: total,
        method: paymentMethod || "Cash",
        source: "Invoice",
        date: invoiceDate || new Date(),
        notes: "Payment recorded upon invoice creation",
      });

      await payment.save();

      // Update invoice with payment information
      createdInvoice.amountPaid = total;
      createdInvoice.balanceDue = 0;
      createdInvoice.payments = [payment._id];
      if (createdInvoice.invoiceType === "proforma") {
        createdInvoice.invoiceType = "tax";
      }
      if (!createdInvoice.taxInvoiceNumber) {
        createdInvoice.taxInvoiceNumber = await generateTaxInvoiceNumber(
          Counter,
          Invoice,
          settings,
          invoiceDate,
          timezone,
        );
      }
      await createdInvoice.save();
    }

    res.status(201).json(createdInvoice);
  } catch (error) {
    console.error("Error creating invoice:", error);
    res.status(500).json({ message: error.message || "Error creating invoice" });
  }
};

// @desc    Update invoice status
// @route   PUT /api/invoices/:id/status
// @access  Private
const updateInvoiceStatus = async (req, res) => {
  try {
    const { Invoice, Payment, Settings, Counter } = getTenantModels(
      req.dbConnection,
    );
    const { status } = req.body;
    const invoice = await Invoice.findById(req.params.id);

    if (invoice) {
      if (status === "paid") {
        const remaining = Math.max(
          0,
          (invoice.total || 0) - (invoice.amountPaid || 0),
        );
        if (remaining > 0) {
          const payment = new Payment({
            invoice: invoice._id,
            customer: invoice.customer,
            amount: remaining,
            method: invoice.paymentMethod || "Cash",
            source: "Invoice",
            date: new Date(),
            notes: "Payment recorded upon marking invoice as paid",
          });
          await payment.save();
          if (!Array.isArray(invoice.payments)) invoice.payments = [];
          invoice.payments.push(payment._id);
        }
        invoice.amountPaid = invoice.total;
        if (invoice.invoiceType === "proforma") {
          invoice.invoiceType = "tax";
        }
      } else if (status === "cancelled") {
        await Payment.updateMany(
          { invoice: invoice._id, status: "active" },
          { status: "deleted" },
        );
        invoice.amountPaid = 0;
      } else if (status === "refunded") {
        await Payment.updateMany(
          { invoice: invoice._id, status: "active" },
          { status: "refunded" },
        );
      }

      invoice.status = status;

      if (
        invoice.status !== "draft" &&
        invoice.invoiceType !== "proforma" &&
        !invoice.taxInvoiceNumber
      ) {
        const [settings, timezone] = await Promise.all([
          Settings.findOne(),
          getTenantTimezone(req.dbConnection),
        ]);
        invoice.taxInvoiceNumber = await generateTaxInvoiceNumber(
          Counter,
          Invoice,
          settings,
          invoice.invoiceDate,
          getSafeTimezone(timezone),
        );
      }

      const updatedInvoice = await invoice.save();
      res.json(updatedInvoice);
    } else {
      res.status(404).json({ message: "Invoice not found" });
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Write off an invoice
// @route   PUT /api/invoices/:id/write-off
// @access  Private
const writeOffInvoice = async (req, res) => {
  try {
    const { Invoice } = getTenantModels(req.dbConnection);
    const invoice = await Invoice.findById(req.params.id);

    if (invoice) {
      invoice.isWrittenOff = true;
      invoice.status = "written-off";
      // balanceDue will be calculated by pre-save hook

      const updatedInvoice = await invoice.save();
      res.json(updatedInvoice);
    } else {
      res.status(404).json({ message: "Invoice not found" });
    }
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc Update invoice
// @route PUT /api/invoices/:id
// @access Private
const updateInvoice = async (req, res) => {
  try {
    const { Invoice, Settings, Counter } = getTenantModels(req.dbConnection);
    const invoice = await Invoice.findById(req.params.id);

    if (invoice) {
      const { editReason, editedBy, ...updateData } = req.body;

      // Guard finalized tax invoices against silent financial edits
      const isFinalizedTaxInvoice =
        invoice.invoiceType !== "proforma" &&
        ["sent", "partially_paid", "paid", "overdue"].includes(invoice.status);
      const financialFields = [
        "items",
        "subtotal",
        "tax",
        "total",
        "discount",
        "deliveryCharge",
      ];
      const modifiesFinancials = financialFields.some(
        (field) => updateData[field] !== undefined,
      );
      if (isFinalizedTaxInvoice && modifiesFinancials && !editReason?.trim()) {
        return res.status(400).json({
          message:
            "An audit reason is required to modify a finalized tax invoice. Consider issuing a Credit Note instead.",
        });
      }

      // Add to edit history if edit reason provided
      if (editReason) {
        invoice.editHistory.push({
          editedAt: new Date(),
          editedBy: editedBy || "User",
          reason: editReason,
        });
      }

      // Update invoice fields
      Object.keys(updateData).forEach((key) => {
        invoice[key] = updateData[key];
      });

      if (!invoice.currency?.code) {
        invoice.currency = undefined;
        invoice.exchangeRate = undefined;
      }

      if (
        invoice.status !== "draft" &&
        invoice.invoiceType !== "proforma" &&
        !invoice.taxInvoiceNumber
      ) {
        const [settings, timezone] = await Promise.all([
          Settings.findOne(),
          getTenantTimezone(req.dbConnection),
        ]);
        invoice.taxInvoiceNumber = await generateTaxInvoiceNumber(
          Counter,
          Invoice,
          settings,
          invoice.invoiceDate,
          getSafeTimezone(timezone),
        );
      }

      const updatedInvoice = await invoice.save();
      res.json(updatedInvoice);
    } else {
      res.status(404).json({ message: "Invoice not found" });
    }
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc Delete invoice (soft delete)
// @route DELETE /api/invoices/:id
// @access Private
const deleteInvoice = async (req, res) => {
  try {
    const { Invoice, Payment } = getTenantModels(req.dbConnection);
    const invoice = await Invoice.findById(req.params.id);

    if (invoice) {
      // Soft delete associated payments
      await Payment.updateMany(
        { invoice: req.params.id },
        { status: "deleted" },
      );

      // Soft delete the invoice
      invoice.status = "deleted";
      await invoice.save();

      res.json({ message: "Invoice deleted successfully" });
    } else {
      res.status(404).json({ message: "Invoice not found" });
    }
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc    Issue a Credit Note against a finalized invoice
// @route   POST /api/invoices/:id/credit-note
// @access  Private
const createCreditNote = async (req, res) => {
  try {
    const { Invoice, Counter } = getTenantModels(req.dbConnection);
    const original = await Invoice.findById(req.params.id);

    if (!original) {
      return res.status(404).json({ message: "Original invoice not found" });
    }
    if (
      original.status === "draft" ||
      original.status === "deleted" ||
      original.status === "cancelled" ||
      original.invoiceType === "proforma" ||
      original.invoiceType === "credit_note"
    ) {
      return res.status(400).json({
        message:
          "Credit notes can only be issued against finalized tax invoices.",
      });
    }

    const { items, subtotal, tax, discount, deliveryCharge, total, reason } =
      req.body;
    const timezone = getSafeTimezone(await getTenantTimezone(req.dbConnection));
    const creditDate = new Date();
    const creditNoteNumber = await generateCreditNoteNumber(
      Counter,
      Invoice,
      creditDate,
      timezone,
    );

    const cnSubtotal =
      subtotal !== undefined ? Number(subtotal) : original.subtotal || 0;
    const cnTax = tax !== undefined ? Number(tax) : original.tax || 0;
    const cnDiscount =
      discount !== undefined ? Number(discount) : original.discount || 0;
    const cnDelivery =
      deliveryCharge !== undefined
        ? Number(deliveryCharge)
        : original.deliveryCharge || 0;
    const cnTotal =
      total !== undefined ? Number(total) : original.total || 0;

    if (cnTotal <= 0 || cnTotal > (original.total || 0)) {
      return res.status(400).json({
        message:
          "Credit note total must be greater than 0 and cannot exceed the original invoice total.",
      });
    }

    const creditNote = new Invoice({
      invoiceNumber: creditNoteNumber,
      invoiceType: "credit_note",
      creditedInvoice: original._id,
      creditReason: reason || `Credit note for ${original.invoiceNumber}`,
      customer: original.customer,
      customerInfo: original.customerInfo,
      placeOfSupply: original.placeOfSupply,
      items: Array.isArray(items) && items.length > 0 ? items : original.items,
      subtotal: cnSubtotal,
      tax: cnTax,
      taxRate: original.taxRate || 0,
      discount: cnDiscount,
      deliveryCharge: cnDelivery,
      total: cnTotal,
      amountPaid: cnTotal,
      balanceDue: 0,
      status: "paid",
      invoiceDate: creditDate,
      currency: original.currency?.code ? original.currency : undefined,
      exchangeRate: original.exchangeRate?.rate
        ? original.exchangeRate
        : undefined,
      notes: reason || `Credit Note against ${original.invoiceNumber}`,
    });

    const savedCreditNote = await creditNote.save();

    // Reduce outstanding balance on the original invoice cleanly
    const currentPaid = original.amountPaid || 0;
    if (cnTotal >= (original.total || 0) && currentPaid === 0) {
      original.status = "refunded";
      original.balanceDue = 0;
    } else {
      original.amountPaid = Math.min(original.total, currentPaid + cnTotal);
      if (original.amountPaid >= original.total) {
        original.status = "paid";
      }
    }
    original.editHistory.push({
      editedAt: new Date(),
      editedBy: req.user?.name || "User",
      reason: `Issued Credit Note ${creditNoteNumber}${reason ? `: ${reason}` : ""}`,
    });
    await original.save();

    res.status(201).json(savedCreditNote);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

module.exports = {
  getInvoices,
  getInvoiceById,
  createInvoice,
  updateInvoice,
  updateInvoiceStatus,
  writeOffInvoice,
  createCreditNote,
  deleteInvoice,
};
