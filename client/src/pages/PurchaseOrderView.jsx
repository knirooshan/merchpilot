import { useState } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSelector } from "react-redux";
import { pdf } from "@react-pdf/renderer";
import apiClient from "../api/apiClient";
import { ENDPOINTS } from "../config/api";
import {
  ArrowLeft,
  Download,
  Printer,
  Edit,
  Send,
  PackageCheck,
  XCircle,
  DollarSign,
  Trash2,
} from "lucide-react";
import toast from "react-hot-toast";
import PurchaseOrderPDF from "../components/PurchaseOrderPDF";
import SupplierPaymentModal from "../components/SupplierPaymentModal";
import { formatCurrency } from "../utils/currency";
import { formatDate } from "../utils/date";
import { urlToBase64 } from "../utils/imageUtils";
import {
  invalidateOnPOMutation,
  invalidateOnSupplierPaymentMutation,
} from "../lib/queryInvalidation";
import { canDelete } from "../utils/permissions";

const PO_STATUS_STYLES = {
  draft: "bg-slate-800 text-slate-300 border-slate-700",
  sent: "bg-blue-900/40 text-blue-400 border-blue-800",
  partially_received: "bg-amber-900/40 text-amber-400 border-amber-800",
  received: "bg-green-900/40 text-green-400 border-green-800",
  cancelled: "bg-red-900/40 text-red-400 border-red-800",
};

const PAY_STATUS_STYLES = {
  unpaid: "bg-red-900/40 text-red-400 border-red-800",
  partially_paid: "bg-amber-900/40 text-amber-400 border-amber-800",
  paid: "bg-green-900/40 text-green-400 border-green-800",
};

const PurchaseOrderView = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useSelector((state) => state.auth);
  const { data: settings } = useSelector((state) => state.settings);
  const [downloadingPDF, setDownloadingPDF] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState(null);

  const { data: po, isLoading } = useQuery({
    queryKey: ["purchaseOrder", id],
    queryFn: async () => {
      const { data } = await apiClient.get(ENDPOINTS.PURCHASE_ORDER_BY_ID(id));
      return data;
    },
    enabled: Boolean(id),
  });

  const { data: logoBase64 } = useQuery({
    queryKey: ["logoBase64", settings?.logo],
    queryFn: async () => {
      if (!settings?.logo) return null;
      return urlToBase64(settings.logo, user?.token);
    },
    enabled: Boolean(settings?.logo),
  });

  const statusMutation = useMutation({
    mutationFn: async (nextStatus) => {
      const { data } = await apiClient.put(ENDPOINTS.PURCHASE_ORDER_BY_ID(id), {
        status: nextStatus,
        reason: `Status changed to ${nextStatus}`,
      });
      return data;
    },
    onSuccess: () => {
      toast.success("Purchase Order status updated");
      invalidateOnPOMutation(queryClient);
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Failed to update status");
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

  const generatePdfBlob = async () => {
    const pdfDoc = (
      <PurchaseOrderPDF
        purchaseOrder={po}
        settings={{ ...settings, logo: logoBase64 }}
      />
    );
    return pdf(pdfDoc).toBlob();
  };

  const handleDownloadPDF = async () => {
    setDownloadingPDF(true);
    try {
      const blob = await generatePdfBlob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${po.poNumber}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Error downloading PO PDF:", error);
      toast.error("Failed to generate PDF");
    } finally {
      setDownloadingPDF(false);
    }
  };

  const handlePrintPDF = async () => {
    setDownloadingPDF(true);
    try {
      const blob = await generatePdfBlob();
      const url = window.URL.createObjectURL(blob);
      window.open(url, "_blank");
    } catch (error) {
      console.error("Error opening PO PDF:", error);
      toast.error("Failed to open PDF for printing");
    } finally {
      setDownloadingPDF(false);
    }
  };

  if (isLoading) return <div className="text-white">Loading...</div>;
  if (!po) return <div className="text-white">Purchase Order not found</div>;

  const canReceive = ["draft", "sent", "partially_received"].includes(po.status);
  const canEdit = ["draft", "sent"].includes(po.status);
  const poBalanceDue = Math.max(
    0,
    Math.round(((po.total || 0) - (po.amountPaid || 0)) * 100) / 100,
  );
  const canRecordPayment =
    !["cancelled", "deleted"].includes(po.status) && poBalanceDue > 0;
  const poPaymentStatus =
    poBalanceDue <= 0.005 && (po.total || 0) > 0
      ? "paid"
      : (po.amountPaid || 0) > 0
        ? "partially_paid"
        : "unpaid";

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header Actions */}
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/purchase-orders"
            className="p-2 bg-slate-900 border border-slate-800 rounded text-slate-300 hover:text-white"
          >
            <ArrowLeft size={18} />
          </Link>
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl font-bold text-white">{po.poNumber}</h1>
              <span
                className={`inline-flex items-center leading-tight px-2.5 py-0.5 text-xs rounded-full border capitalize font-medium ${
                  PO_STATUS_STYLES[po.status] || PO_STATUS_STYLES.draft
                }`}
              >
                {(po.status || "draft").replace("_", " ")}
              </span>
              <span
                className={`inline-flex items-center leading-tight px-2.5 py-0.5 text-xs rounded-full border capitalize font-medium ${
                  PAY_STATUS_STYLES[poPaymentStatus] || PAY_STATUS_STYLES.unpaid
                }`}
              >
                {poPaymentStatus.replace("_", " ")}
              </span>
            </div>
            <p className="text-sm text-slate-400">
              Supplier: {po.vendor?.name || po.vendorInfo?.name || "-"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {po.status === "draft" && (
            <button
              onClick={() => statusMutation.mutate("sent")}
              disabled={statusMutation.isPending}
              className="flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm"
            >
              <Send size={15} />
              Mark as Sent
            </button>
          )}
          {canRecordPayment && (
            <button
              onClick={() => {
                setEditingPayment(null);
                setPaymentModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-sm font-medium"
            >
              <DollarSign size={16} />
              Record Payment
            </button>
          )}
          {canReceive && (
            <button
              onClick={() =>
                navigate("/grns/create", {
                  state: { purchaseOrderId: po._id },
                })
              }
              className="flex items-center gap-1.5 px-3 py-2 bg-green-600 hover:bg-green-700 text-white rounded text-sm font-medium"
            >
              <PackageCheck size={16} />
              Receive Goods (Create GRN)
            </button>
          )}
          {canEdit && (
            <Link
              to={`/purchase-orders/edit/${po._id}`}
              className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 rounded text-sm"
            >
              <Edit size={15} />
              Edit
            </Link>
          )}
          <button
            onClick={handleDownloadPDF}
            disabled={downloadingPDF}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 rounded text-sm"
          >
            <Download size={15} />
            {downloadingPDF ? "Generating..." : "Download PDF"}
          </button>
          <button
            onClick={handlePrintPDF}
            disabled={downloadingPDF}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 rounded text-sm"
          >
            <Printer size={15} />
            Print
          </button>
          {["draft", "sent"].includes(po.status) && (
            <button
              onClick={() => {
                if (window.confirm("Cancel this Purchase Order?")) {
                  statusMutation.mutate("cancelled");
                }
              }}
              className="flex items-center gap-1.5 px-3 py-2 bg-red-900/40 hover:bg-red-900/70 text-red-300 border border-red-800 rounded text-sm"
            >
              <XCircle size={15} />
              Cancel PO
            </button>
          )}
        </div>
      </div>

      {/* Details Card */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-5">
          <h3 className="text-xs font-semibold uppercase text-slate-400 mb-2">
            Supplier Details
          </h3>
          <p className="text-white font-semibold">
            {po.vendor?.name || po.vendorInfo?.name || "-"}
          </p>
          {(po.vendor?.contactPerson || po.vendorInfo?.contactPerson) && (
            <p className="text-sm text-slate-300">
              Attn: {po.vendor?.contactPerson || po.vendorInfo?.contactPerson}
            </p>
          )}
          {(po.vendor?.email || po.vendorInfo?.email) && (
            <p className="text-sm text-slate-400">
              {po.vendor?.email || po.vendorInfo?.email}
            </p>
          )}
          {(po.vendor?.phone || po.vendorInfo?.phone) && (
            <p className="text-sm text-slate-400">
              {po.vendor?.phone || po.vendorInfo?.phone}
            </p>
          )}
          {(po.vendor?.address || po.vendorInfo?.address) && (
            <p className="text-sm text-slate-400 mt-1">
              {po.vendor?.address || po.vendorInfo?.address}
            </p>
          )}
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-lg p-5 space-y-2 text-sm">
          <h3 className="text-xs font-semibold uppercase text-slate-400 mb-2">
            Order Dates & Ref
          </h3>
          <div className="flex justify-between">
            <span className="text-slate-400">PO Date:</span>
            <span className="text-white">{formatDate(po.poDate, settings)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Expected Date:</span>
            <span className="text-white">
              {po.expectedDate ? formatDate(po.expectedDate, settings) : "-"}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Reference:</span>
            <span className="text-white">{po.reference || "-"}</span>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-lg p-5 space-y-2 text-sm">
          <h3 className="text-xs font-semibold uppercase text-slate-400 mb-2">
            Financial Summary
          </h3>
          <div className="flex justify-between">
            <span className="text-slate-400">Subtotal:</span>
            <span className="text-white">
              {formatCurrency(po.subtotal || 0, settings)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Tax:</span>
            <span className="text-white">
              {formatCurrency(po.tax || 0, settings)}
            </span>
          </div>
          {(po.shippingCost || 0) > 0 && (
            <div className="flex justify-between">
              <span className="text-slate-400">Shipping:</span>
              <span className="text-white">
                {formatCurrency(po.shippingCost, settings)}
              </span>
            </div>
          )}
          {(po.discount || 0) > 0 && (
            <div className="flex justify-between">
              <span className="text-slate-400">Discount:</span>
              <span className="text-red-400">
                -{formatCurrency(po.discount, settings)}
              </span>
            </div>
          )}
          <div className="flex justify-between border-t border-slate-800 pt-2 text-base font-bold">
            <span className="text-white">Total:</span>
            <span className="text-blue-400">
              {formatCurrency(po.total || 0, settings)}
            </span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-slate-400">Paid:</span>
            <span className="text-green-400 font-semibold">
              {formatCurrency(po.amountPaid || 0, settings)}
            </span>
          </div>
          <div className="flex justify-between text-sm font-bold">
            <span className="text-slate-400">Balance Due:</span>
            <span
              className={
                poBalanceDue > 0 ? "text-amber-400" : "text-green-400"
              }
            >
              {formatCurrency(poBalanceDue, settings)}
            </span>
          </div>
        </div>
      </div>

      {/* Items Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800">
          <h2 className="text-lg font-semibold text-white">Order Items</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-800 text-sm">
            <thead className="bg-slate-950 text-xs text-slate-400 uppercase">
              <tr>
                <th className="px-6 py-3 text-left">Item</th>
                <th className="px-6 py-3 text-right">Ordered</th>
                <th className="px-6 py-3 text-right">Received</th>
                <th className="px-6 py-3 text-right">Remaining</th>
                <th className="px-6 py-3 text-right">Unit Cost</th>
                <th className="px-6 py-3 text-right">Tax</th>
                <th className="px-6 py-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {(po.items || []).map((item, idx) => {
                const ordered = item.orderedQty || 0;
                const received = item.receivedQty || 0;
                const remaining = Math.max(0, ordered - received);
                return (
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
                    <td className="px-6 py-3 text-right text-slate-200">
                      {ordered}
                    </td>
                    <td className="px-6 py-3 text-right text-green-400 font-medium">
                      {received}
                    </td>
                    <td className="px-6 py-3 text-right text-amber-400">
                      {remaining}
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
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Linked GRNs */}
      <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">
            Linked GRNs ({po.grns?.length || 0})
          </h2>
        </div>
        {po.grns && po.grns.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-800 text-sm">
              <thead className="bg-slate-950 text-xs text-slate-400 uppercase">
                <tr>
                  <th className="px-6 py-3 text-left">GRN #</th>
                  <th className="px-6 py-3 text-left">Supplier Bill #</th>
                  <th className="px-6 py-3 text-left">Received Date</th>
                  <th className="px-6 py-3 text-left">Status</th>
                  <th className="px-6 py-3 text-right">Total</th>
                  <th className="px-6 py-3 text-right">Paid</th>
                  <th className="px-6 py-3 text-right">Balance Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {po.grns.map((grn) => (
                  <tr key={grn._id} className="hover:bg-slate-800/40">
                    <td className="px-6 py-3">
                      <Link
                        to={`/grns/${grn._id}`}
                        className="text-blue-400 hover:underline font-medium"
                      >
                        {grn.grnNumber}
                      </Link>
                    </td>
                    <td className="px-6 py-3 text-slate-300">
                      {grn.supplierInvoiceNumber || "-"}
                    </td>
                    <td className="px-6 py-3 text-slate-400">
                      {formatDate(grn.receivedDate, settings)}
                    </td>
                    <td className="px-6 py-3 capitalize text-slate-300">
                      {grn.status}
                    </td>
                    <td className="px-6 py-3 text-right text-white">
                      {formatCurrency(grn.total || 0, settings)}
                    </td>
                    <td className="px-6 py-3 text-right text-green-400">
                      {formatCurrency(grn.amountPaid || 0, settings)}
                    </td>
                    <td className="px-6 py-3 text-right text-amber-400 font-semibold">
                      {formatCurrency(grn.balanceDue || 0, settings)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-6 py-8 text-center text-slate-500 text-sm">
            No goods received yet against this Purchase Order.
          </div>
        )}
      </div>

      {/* Supplier Payment History */}
      <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">
            Supplier Payment History ({po.payments?.length || 0})
          </h2>
          {canRecordPayment && (
            <button
              onClick={() => {
                setEditingPayment(null);
                setPaymentModalOpen(true);
              }}
              className="text-xs px-3 py-1.5 bg-emerald-600/20 text-emerald-400 border border-emerald-800 rounded hover:bg-emerald-600/30"
            >
              + Record Payment
            </button>
          )}
        </div>
        {po.payments && po.payments.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-800 text-sm">
              <thead className="bg-slate-950 text-xs text-slate-400 uppercase">
                <tr>
                  <th className="px-6 py-3 text-left">Date</th>
                  <th className="px-6 py-3 text-left">Applied To</th>
                  <th className="px-6 py-3 text-left">Method</th>
                  <th className="px-6 py-3 text-left">Reference</th>
                  <th className="px-6 py-3 text-left">Notes</th>
                  <th className="px-6 py-3 text-right">Amount</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {po.payments.map((p) => (
                  <tr key={p._id} className="hover:bg-slate-800/40">
                    <td className="px-6 py-3 text-slate-300">
                      {formatDate(p.date, settings)}
                    </td>
                    <td className="px-6 py-3">
                      {p.grn ? (
                        <Link
                          to={`/grns/${p.grn._id || p.grn}`}
                          className="text-blue-400 hover:underline text-xs font-medium"
                        >
                          {p.grn.grnNumber || "GRN"}
                        </Link>
                      ) : (
                        <span className="inline-flex items-center leading-tight px-2 py-0.5 rounded-full text-xs bg-emerald-950 text-emerald-400 border border-emerald-800">
                          PO Advance
                        </span>
                      )}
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
            No supplier payments recorded yet for this Purchase Order.
          </div>
        )}
      </div>

      {(po.notes || po.terms) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {po.notes && (
            <div className="bg-slate-900 border border-slate-800 rounded-lg p-5">
              <h3 className="text-xs font-semibold uppercase text-slate-400 mb-2">
                Notes
              </h3>
              <p className="text-sm text-slate-300 whitespace-pre-line">
                {po.notes}
              </p>
            </div>
          )}
          {po.terms && (
            <div className="bg-slate-900 border border-slate-800 rounded-lg p-5">
              <h3 className="text-xs font-semibold uppercase text-slate-400 mb-2">
                Terms & Conditions
              </h3>
              <p className="text-sm text-slate-300 whitespace-pre-line">
                {po.terms}
              </p>
            </div>
          )}
        </div>
      )}

      <SupplierPaymentModal
        isOpen={paymentModalOpen}
        onClose={() => {
          setPaymentModalOpen(false);
          setEditingPayment(null);
        }}
        purchaseOrder={po}
        grn={editingPayment?.grn || null}
        totalDue={
          editingPayment?.grn
            ? po.grns?.find(
                (g) => String(g._id) === String(editingPayment.grn._id || editingPayment.grn),
              )?.balanceDue || 0
            : poBalanceDue
        }
        initialData={editingPayment}
        isSaving={savePaymentMutation.isPending}
        onSave={(payload) => savePaymentMutation.mutate(payload)}
      />
    </div>
  );
};

export default PurchaseOrderView;
