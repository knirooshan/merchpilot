import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSelector } from "react-redux";
import apiClient from "../api/apiClient";
import { ENDPOINTS } from "../config/api";
import {
  ArrowLeft,
  PackageCheck,
  DollarSign,
  Edit,
  Trash2,
  XCircle,
  CheckCircle2,
} from "lucide-react";
import toast from "react-hot-toast";
import SupplierPaymentModal from "../components/SupplierPaymentModal";
import { formatCurrency } from "../utils/currency";
import { formatDate } from "../utils/date";
import {
  invalidateOnGRNMutation,
  invalidateOnSupplierPaymentMutation,
} from "../lib/queryInvalidation";
import { canDelete } from "../utils/permissions";

const GRN_STATUS_STYLES = {
  draft: "bg-slate-800 text-slate-300 border-slate-700",
  confirmed: "bg-green-900/40 text-green-400 border-green-800",
  cancelled: "bg-red-900/40 text-red-400 border-red-800",
};

const PAY_STATUS_STYLES = {
  unpaid: "bg-red-900/40 text-red-400 border-red-800",
  partially_paid: "bg-amber-900/40 text-amber-400 border-amber-800",
  paid: "bg-green-900/40 text-green-400 border-green-800",
};

const GRNView = () => {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const { user } = useSelector((state) => state.auth);
  const { data: settings } = useSelector((state) => state.settings);

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState(null);

  const { data: grn, isLoading } = useQuery({
    queryKey: ["grn", id],
    queryFn: async () => {
      const { data } = await apiClient.get(ENDPOINTS.GRN_BY_ID(id));
      return data;
    },
    enabled: Boolean(id),
  });

  const confirmMutation = useMutation({
    mutationFn: async () => {
      const { data } = await apiClient.post(ENDPOINTS.GRN_CONFIRM(id));
      return data;
    },
    onSuccess: () => {
      toast.success("GRN confirmed and inventory updated");
      invalidateOnGRNMutation(queryClient);
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Failed to confirm GRN");
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async () => {
      const { data } = await apiClient.post(ENDPOINTS.GRN_CANCEL(id));
      return data;
    },
    onSuccess: () => {
      toast.success("GRN cancelled and stock reversed");
      invalidateOnGRNMutation(queryClient);
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Failed to cancel GRN");
    },
  });

  const savePaymentMutation = useMutation({
    mutationFn: async (payload) => {
      if (editingPayment) {
        const { data } = await apiClient.put(
          ENDPOINTS.SUPPLIER_PAYMENT_BY_ID(editingPayment._id),
          payload,
        );
        return data;
      }
      const { data } = await apiClient.post(
        ENDPOINTS.SUPPLIER_PAYMENTS,
        payload,
      );
      return data;
    },
    onSuccess: () => {
      toast.success(
        editingPayment ? "Payment updated" : "Supplier payment recorded",
      );
      setPaymentModalOpen(false);
      setEditingPayment(null);
      invalidateOnSupplierPaymentMutation(queryClient);
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Failed to save payment");
    },
  });

  const deletePaymentMutation = useMutation({
    mutationFn: async (paymentId) => {
      await apiClient.delete(ENDPOINTS.SUPPLIER_PAYMENT_BY_ID(paymentId));
    },
    onSuccess: () => {
      toast.success("Supplier payment deleted");
      invalidateOnSupplierPaymentMutation(queryClient);
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Failed to delete payment");
    },
  });

  if (isLoading) return <div className="text-white">Loading GRN...</div>;
  if (!grn) return <div className="text-white">GRN not found</div>;

  const grnBalanceDue = Math.max(
    0,
    Math.round(((grn.total || 0) - (grn.amountPaid || 0)) * 100) / 100,
  );
  const grnPayStatus =
    grnBalanceDue <= 0.005 && (grn.total || 0) > 0
      ? "paid"
      : (grn.amountPaid || 0) > 0
        ? "partially_paid"
        : "unpaid";

  const isOverdue =
    grn.status === "confirmed" &&
    grnBalanceDue > 0 &&
    grn.dueDate &&
    new Date(grn.dueDate) < new Date();

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/grns"
            className="p-2 bg-slate-900 border border-slate-800 rounded text-slate-300 hover:text-white"
          >
            <ArrowLeft size={18} />
          </Link>
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl font-bold text-white">{grn.grnNumber}</h1>
              <span
                className={`inline-flex items-center leading-tight px-2.5 py-0.5 text-xs rounded-full border capitalize font-medium ${
                  GRN_STATUS_STYLES[grn.status] || GRN_STATUS_STYLES.draft
                }`}
              >
                {grn.status}
              </span>
              {grn.status === "confirmed" && (
                <span
                  className={`inline-flex items-center leading-tight px-2.5 py-0.5 text-xs rounded-full border capitalize font-medium ${
                    PAY_STATUS_STYLES[grnPayStatus] ||
                    PAY_STATUS_STYLES.unpaid
                  }`}
                >
                  {grnPayStatus.replace("_", " ")}
                </span>
              )}
              {grn.inventoryApplied && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-full bg-emerald-950 text-emerald-400 border border-emerald-800">
                  <CheckCircle2 size={12} />
                  Stock Applied
                </span>
              )}
            </div>
            <p className="text-sm text-slate-400">
              Supplier: {grn.vendor?.name || grn.vendorInfo?.name || "-"}
              {grn.purchaseOrder && (
                <>
                  {" · "}
                  PO:{" "}
                  <Link
                    to={`/purchase-orders/${grn.purchaseOrder._id}`}
                    className="text-blue-400 hover:underline"
                  >
                    {grn.purchaseOrder.poNumber}
                  </Link>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {grn.status === "draft" && (
            <>
              <Link
                to={`/grns/edit/${grn._id}`}
                className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 rounded text-sm"
              >
                <Edit size={15} />
                Edit Draft
              </Link>
              <button
                onClick={() => {
                  if (
                    window.confirm(
                      "Confirm this GRN? This will increase product stock and update product cost prices.",
                    )
                  ) {
                    confirmMutation.mutate();
                  }
                }}
                disabled={confirmMutation.isPending}
                className="flex items-center gap-1.5 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded text-sm font-medium"
              >
                <PackageCheck size={16} />
                Confirm & Receive Stock
              </button>
            </>
          )}

          {grn.status === "confirmed" && grnBalanceDue > 0 && (
            <button
              onClick={() => {
                setEditingPayment(null);
                setPaymentModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded text-sm font-medium"
            >
              <DollarSign size={16} />
              Record Payment
            </button>
          )}

          {["draft", "confirmed"].includes(grn.status) &&
            (grn.amountPaid || 0) === 0 && (
              <button
                onClick={() => {
                  if (
                    window.confirm(
                      grn.inventoryApplied
                        ? "Cancel this GRN and reverse the added stock?"
                        : "Cancel this GRN?",
                    )
                  ) {
                    cancelMutation.mutate();
                  }
                }}
                disabled={cancelMutation.isPending}
                className="flex items-center gap-1.5 px-3 py-2 bg-red-900/40 hover:bg-red-900/70 text-red-300 border border-red-800 rounded text-sm"
              >
                <XCircle size={15} />
                Cancel GRN
              </button>
            )}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-5 space-y-1.5 text-sm">
          <h3 className="text-xs font-semibold uppercase text-slate-400 mb-2">
            Supplier & Bill Info
          </h3>
          <p className="text-white font-semibold">
            {grn.vendor?.name || grn.vendorInfo?.name || "-"}
          </p>
          <p className="text-slate-400">
            Bill / Invoice #:{" "}
            <span className="text-white">
              {grn.supplierInvoiceNumber || "-"}
            </span>
          </p>
          <p className="text-slate-400">
            Received:{" "}
            <span className="text-white">
              {formatDate(grn.receivedDate, settings)}
            </span>
          </p>
          <p className="text-slate-400">
            Due Date:{" "}
            <span className={isOverdue ? "text-red-400 font-semibold" : "text-white"}>
              {grn.dueDate ? formatDate(grn.dueDate, settings) : "-"}
              {isOverdue ? " (Overdue)" : ""}
            </span>
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-lg p-5 space-y-2 text-sm">
          <h3 className="text-xs font-semibold uppercase text-slate-400 mb-2">
            Bill Breakdown
          </h3>
          <div className="flex justify-between">
            <span className="text-slate-400">Subtotal:</span>
            <span className="text-white">
              {formatCurrency(grn.subtotal || 0, settings)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Tax:</span>
            <span className="text-white">
              {formatCurrency(grn.tax || 0, settings)}
            </span>
          </div>
          {(grn.shippingCost || 0) > 0 && (
            <div className="flex justify-between">
              <span className="text-slate-400">Shipping:</span>
              <span className="text-white">
                {formatCurrency(grn.shippingCost, settings)}
              </span>
            </div>
          )}
          {(grn.discount || 0) > 0 && (
            <div className="flex justify-between">
              <span className="text-slate-400">Discount:</span>
              <span className="text-red-400">
                -{formatCurrency(grn.discount, settings)}
              </span>
            </div>
          )}
          <div className="flex justify-between border-t border-slate-800 pt-2 font-bold text-base">
            <span className="text-white">Total:</span>
            <span className="text-white">
              {formatCurrency(grn.total || 0, settings)}
            </span>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-lg p-5 space-y-2 text-sm">
          <h3 className="text-xs font-semibold uppercase text-slate-400 mb-2">
            Payment Status
          </h3>
          <div className="flex justify-between">
            <span className="text-slate-400">Total Billed:</span>
            <span className="text-white">
              {formatCurrency(grn.total || 0, settings)}
            </span>
          </div>
          {(grn.advanceApplied || 0) > 0 && (
            <div className="flex justify-between">
              <span className="text-slate-400">PO Advance Applied:</span>
              <span className="text-emerald-400 font-medium">
                {formatCurrency(grn.advanceApplied, settings)}
              </span>
            </div>
          )}
          <div className="flex justify-between">
            <span className="text-slate-400">Amount Paid:</span>
            <span className="text-green-400 font-semibold">
              {formatCurrency(grn.amountPaid || 0, settings)}
            </span>
          </div>
          <div className="flex justify-between border-t border-slate-800 pt-2 text-base font-bold">
            <span className="text-white">Balance Due:</span>
            <span
              className={
                grnBalanceDue > 0 ? "text-amber-400" : "text-green-400"
              }
            >
              {formatCurrency(grnBalanceDue, settings)}
            </span>
          </div>
        </div>
      </div>

      {/* Items Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800">
          <h2 className="text-lg font-semibold text-white">Received Items</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-800 text-sm">
            <thead className="bg-slate-950 text-xs text-slate-400 uppercase">
              <tr>
                <th className="px-6 py-3 text-left">Item</th>
                <th className="px-6 py-3 text-right">Ordered</th>
                <th className="px-6 py-3 text-right">Received</th>
                <th className="px-6 py-3 text-right">Unit Cost</th>
                <th className="px-6 py-3 text-right">Tax</th>
                <th className="px-6 py-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {(grn.items || []).map((item, idx) => (
                <tr key={item._id || idx}>
                  <td className="px-6 py-3 text-white">
                    <div className="font-medium">{item.name}</div>
                    {(item.variantTitle || item.sku) && (
                      <div className="text-xs text-slate-400">
                        {[item.variantTitle, item.sku ? `SKU: ${item.sku}` : ""]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    )}
                  </td>
                  <td className="px-6 py-3 text-right text-slate-400">
                    {item.orderedQty || "-"}
                  </td>
                  <td className="px-6 py-3 text-right text-green-400 font-semibold">
                    {item.receivedQty}
                  </td>
                  <td className="px-6 py-3 text-right text-slate-300">
                    {formatCurrency(item.unitCost || 0, settings)}
                  </td>
                  <td className="px-6 py-3 text-right text-slate-400">
                    {formatCurrency(item.taxAmount || 0, settings)}
                  </td>
                  <td className="px-6 py-3 text-right text-white font-semibold">
                    {formatCurrency(item.total || 0, settings)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Supplier Payment History */}
      <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">
            Supplier Payment History ({grn.payments?.length || 0})
          </h2>
        </div>
        {grn.payments && grn.payments.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-800 text-sm">
              <thead className="bg-slate-950 text-xs text-slate-400 uppercase">
                <tr>
                  <th className="px-6 py-3 text-left">Date</th>
                  <th className="px-6 py-3 text-left">Method</th>
                  <th className="px-6 py-3 text-left">Reference</th>
                  <th className="px-6 py-3 text-left">Notes</th>
                  <th className="px-6 py-3 text-right">Amount</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {grn.payments.map((p) => (
                  <tr key={p._id} className="hover:bg-slate-800/40">
                    <td className="px-6 py-3 text-slate-300">
                      {formatDate(p.date, settings)}
                    </td>
                    <td className="px-6 py-3 text-white">{p.method}</td>
                    <td className="px-6 py-3 text-slate-400 font-mono text-xs">
                      {p.reference || "-"}
                    </td>
                    <td className="px-6 py-3 text-slate-400">
                      {p.notes || "-"}
                    </td>
                    <td className="px-6 py-3 text-right text-green-400 font-semibold">
                      {formatCurrency(p.amount || 0, settings)}
                    </td>
                    <td className="px-6 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => {
                            setEditingPayment(p);
                            setPaymentModalOpen(true);
                          }}
                          title="Edit Payment"
                          className="p-1.5 text-blue-400 hover:bg-blue-900/30 rounded"
                        >
                          <Edit size={15} />
                        </button>
                        {canDelete(user) && (
                          <button
                            onClick={() => {
                              if (
                                window.confirm(
                                  "Delete this supplier payment?",
                                )
                              ) {
                                deletePaymentMutation.mutate(p._id);
                              }
                            }}
                            title="Delete Payment"
                            className="p-1.5 text-red-400 hover:bg-red-900/30 rounded"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-6 py-8 text-center text-slate-500 text-sm">
            No supplier payments recorded yet for this GRN.
          </div>
        )}
      </div>

      {grn.notes && (
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-5">
          <h3 className="text-xs font-semibold uppercase text-slate-400 mb-2">
            Notes
          </h3>
          <p className="text-sm text-slate-300 whitespace-pre-line">
            {grn.notes}
          </p>
        </div>
      )}

      <SupplierPaymentModal
        isOpen={paymentModalOpen}
        onClose={() => {
          setPaymentModalOpen(false);
          setEditingPayment(null);
        }}
        grn={grn}
        totalDue={grnBalanceDue}
        initialData={editingPayment}
        isSaving={savePaymentMutation.isPending}
        onSave={(payload) => savePaymentMutation.mutate(payload)}
      />
    </div>
  );
};

export default GRNView;
