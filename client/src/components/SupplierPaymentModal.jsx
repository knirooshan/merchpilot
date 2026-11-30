import { useState, useEffect } from "react";
import { X } from "lucide-react";
import DateInput from "./DateInput";
import { useSelector } from "react-redux";
import { formatCurrency } from "../utils/currency";

const SupplierPaymentModal = ({
  isOpen,
  onClose,
  onSave,
  grn,
  purchaseOrder,
  totalDue,
  initialData,
  isSaving = false,
}) => {
  const { data: settings } = useSelector((state) => state.settings);
  const [formData, setFormData] = useState({
    amount: initialData?.amount ?? totalDue ?? "",
    date: initialData?.date
      ? initialData.date.split("T")[0]
      : new Date().toISOString().split("T")[0],
    method: initialData?.method || "Bank Transfer",
    reference: initialData?.reference || "",
    notes: initialData?.notes || "",
  });

  useEffect(() => {
    if (isOpen) {
      setFormData({
        amount: initialData?.amount ?? totalDue ?? "",
        date: initialData?.date
          ? initialData.date.split("T")[0]
          : new Date().toISOString().split("T")[0],
        method: initialData?.method || "Bank Transfer",
        reference: initialData?.reference || "",
        notes: initialData?.notes || "",
      });
    }
  }, [isOpen, initialData, totalDue]);

  if (!isOpen) return null;

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const maxAllowed = initialData
    ? (Number(totalDue) || 0) + (Number(initialData.amount) || 0)
    : Number(totalDue) || 0;

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave({
      ...formData,
      amount: parseFloat(formData.amount),
      grnId: grn?._id,
      purchaseOrderId: grn ? undefined : purchaseOrder?._id,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="bg-slate-900 rounded-lg shadow-xl w-full max-w-md border border-slate-700">
        <div className="flex justify-between items-center p-4 border-b border-slate-700">
          <div>
            <h2 className="text-xl font-semibold text-white">
              {initialData ? "Edit Supplier Payment" : "Record Supplier Payment"}
            </h2>
            {grn ? (
              <p className="text-xs text-slate-400 mt-0.5">
                {grn.grnNumber}
                {grn.supplierInvoiceNumber
                  ? ` · Bill #${grn.supplierInvoiceNumber}`
                  : ""}
              </p>
            ) : purchaseOrder ? (
              <p className="text-xs text-slate-400 mt-0.5">
                {purchaseOrder.poNumber} · Advance / PO Payment
              </p>
            ) : null}
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white transition-colors"
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1">
              Amount{" "}
              {!initialData &&
                `(Balance Due: ${formatCurrency(totalDue || 0, settings)})`}
            </label>
            <input
              type="number"
              name="amount"
              step="0.01"
              min="0.01"
              max={maxAllowed > 0 ? maxAllowed : undefined}
              required
              value={formData.amount}
              onChange={handleChange}
              className="w-full bg-slate-950 border border-slate-600 rounded px-3 py-2 text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <DateInput
            label="Payment Date"
            name="date"
            value={formData.date}
            onChange={handleChange}
            required
          />

          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1">
              Payment Method
            </label>
            <select
              name="method"
              value={formData.method}
              onChange={handleChange}
              className="w-full bg-slate-950 border border-slate-600 rounded px-3 py-2 text-white focus:outline-none focus:border-blue-500"
            >
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Cash">Cash</option>
              <option value="Card">Card</option>
              <option value="Cheque">Cheque</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1">
              Reference / Transaction #
            </label>
            <input
              type="text"
              name="reference"
              value={formData.reference}
              onChange={handleChange}
              placeholder="Transfer ID, Cheque #, etc."
              className="w-full bg-slate-950 border border-slate-600 rounded px-3 py-2 text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1">
              Notes
            </label>
            <textarea
              name="notes"
              rows={2}
              value={formData.notes}
              onChange={handleChange}
              className="w-full bg-slate-950 border border-slate-600 rounded px-3 py-2 text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded font-medium disabled:opacity-50"
            >
              {isSaving ? "Saving..." : "Save Payment"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default SupplierPaymentModal;
