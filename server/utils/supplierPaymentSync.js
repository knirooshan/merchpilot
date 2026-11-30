const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Synchronize all active payments (both PO-level advances and GRN-specific payments)
 * across a Purchase Order and its confirmed GRNs in FIFO order.
 */
async function syncPOPaymentsAndGRNs(
  { PurchaseOrder, GoodsReceivedNote, SupplierPayment },
  poId,
) {
  if (!poId) return { po: null, availableAdvance: 0 };

  const po = await PurchaseOrder.findById(poId);
  if (!po || po.status === "deleted") {
    return { po: null, availableAdvance: 0 };
  }

  const [allActivePOPayments, confirmedGRNs] = await Promise.all([
    SupplierPayment.find({
      purchaseOrder: po._id,
      status: "active",
    }),
    GoodsReceivedNote.find({
      purchaseOrder: po._id,
      status: "confirmed",
    }).sort({ receivedDate: 1, createdAt: 1 }),
  ]);

  const poAdvancePayments = allActivePOPayments.filter((p) => !p.grn);
  let availableAdvance = round2(
    poAdvancePayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0),
  );

  for (const grn of confirmedGRNs) {
    const directPayments = allActivePOPayments.filter(
      (p) => p.grn && String(p.grn) === String(grn._id),
    );
    const directPaid = round2(
      directPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0),
    );
    const remaining = Math.max(
      0,
      round2((Number(grn.total) || 0) - directPaid),
    );
    const advanceApplied = round2(Math.min(remaining, availableAdvance));
    availableAdvance = Math.max(0, round2(availableAdvance - advanceApplied));

    grn.advanceApplied = advanceApplied;
    grn.amountPaid = round2(directPaid + advanceApplied);
    grn.payments = directPayments.map((p) => p._id);
    await grn.save();
  }

  po.amountPaid = round2(
    allActivePOPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0),
  );
  po.payments = allActivePOPayments.map((p) => p._id);
  await po.save();

  return { po, availableAdvance };
}

/**
 * Synchronize payment totals on a single GRN (delegating to PO sync when linked).
 */
async function syncGRNPayments(
  { PurchaseOrder, GoodsReceivedNote, SupplierPayment },
  grnId,
) {
  const grn = await GoodsReceivedNote.findById(grnId);
  if (!grn) return null;

  if (grn.purchaseOrder) {
    await syncPOPaymentsAndGRNs(
      { PurchaseOrder, GoodsReceivedNote, SupplierPayment },
      grn.purchaseOrder,
    );
    return GoodsReceivedNote.findById(grnId);
  }

  const activePayments = await SupplierPayment.find({
    grn: grn._id,
    status: "active",
  });

  grn.advanceApplied = 0;
  grn.amountPaid = round2(
    activePayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0),
  );
  grn.payments = activePayments.map((p) => p._id);
  await grn.save();
  return grn;
}

module.exports = {
  syncPOPaymentsAndGRNs,
  syncGRNPayments,
};
