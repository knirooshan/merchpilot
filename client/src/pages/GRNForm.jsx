import { useState, useEffect, useMemo } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSelector } from "react-redux";
import apiClient from "../api/apiClient";
import { ENDPOINTS } from "../config/api";
import { ArrowLeft, Plus, Trash2, Save, PackageCheck } from "lucide-react";
import toast from "react-hot-toast";
import DateInput from "../components/DateInput";
import { formatCurrency } from "../utils/currency";
import { invalidateOnGRNMutation } from "../lib/queryInvalidation";

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const emptyGRNItem = () => ({
  poItemId: "",
  product: "",
  variantId: "",
  variantTitle: "",
  name: "",
  sku: "",
  orderedQty: 0,
  receivedQty: 1,
  unitCost: 0,
  taxRate: 0,
});

const GRNForm = () => {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { data: settings } = useSelector((state) => state.settings);

  const initialPOId = location.state?.purchaseOrderId || "";

  const [formData, setFormData] = useState({
    purchaseOrder: initialPOId,
    vendor: "",
    receivedDate: new Date().toISOString().split("T")[0],
    dueDate: "",
    supplierInvoiceNumber: "",
    discount: 0,
    shippingCost: 0,
    notes: "",
  });
  const [items, setItems] = useState([emptyGRNItem()]);
  const [poPrefilledId, setPoPrefilledId] = useState("");

  const { data: vendors = [] } = useQuery({
    queryKey: ["vendors", "all"],
    queryFn: async () => {
      const res = await apiClient.get(ENDPOINTS.VENDORS);
      return Array.isArray(res.data) ? res.data : res.data?.data || [];
    },
  });

  const { data: products = [] } = useQuery({
    queryKey: ["products", "all"],
    queryFn: async () => {
      const res = await apiClient.get(ENDPOINTS.PRODUCTS);
      return Array.isArray(res.data) ? res.data : res.data?.data || [];
    },
  });

  const { data: openPOs = [] } = useQuery({
    queryKey: ["purchaseOrders", "receivable"],
    queryFn: async () => {
      const res = await apiClient.get(ENDPOINTS.PURCHASE_ORDERS, {
        params: { status: "draft,sent,partially_received" },
      });
      return Array.isArray(res.data) ? res.data : res.data?.data || [];
    },
    enabled: !isEdit,
  });

  const { data: existingGRN, isLoading: loadingGRN } = useQuery({
    queryKey: ["grn", id],
    queryFn: async () => {
      const res = await apiClient.get(ENDPOINTS.GRN_BY_ID(id));
      return res.data;
    },
    enabled: isEdit,
  });

  const { data: selectedPO } = useQuery({
    queryKey: ["purchaseOrder", formData.purchaseOrder],
    queryFn: async () => {
      const res = await apiClient.get(
        ENDPOINTS.PURCHASE_ORDER_BY_ID(formData.purchaseOrder),
      );
      return res.data;
    },
    enabled: !isEdit && Boolean(formData.purchaseOrder),
  });

  // Prefill from existing GRN when editing
  useEffect(() => {
    if (existingGRN) {
      setFormData({
        purchaseOrder:
          existingGRN.purchaseOrder?._id || existingGRN.purchaseOrder || "",
        vendor: existingGRN.vendor?._id || existingGRN.vendor || "",
        receivedDate: existingGRN.receivedDate
          ? existingGRN.receivedDate.split("T")[0]
          : new Date().toISOString().split("T")[0],
        dueDate: existingGRN.dueDate ? existingGRN.dueDate.split("T")[0] : "",
        supplierInvoiceNumber: existingGRN.supplierInvoiceNumber || "",
        discount: existingGRN.discount || 0,
        shippingCost: existingGRN.shippingCost || 0,
        notes: existingGRN.notes || "",
      });
      setItems(
        (existingGRN.items || []).map((it) => ({
          poItemId: it.poItemId || "",
          product: it.product?._id || it.product || "",
          variantId: it.variantId || "",
          variantTitle: it.variantTitle || "",
          name: it.name || "",
          sku: it.sku || "",
          orderedQty: it.orderedQty || 0,
          receivedQty: it.receivedQty ?? 0,
          unitCost: it.unitCost ?? 0,
          taxRate: it.taxRate ?? 0,
        })),
      );
    }
  }, [existingGRN]);

  // Prefill from selected PO when creating
  useEffect(() => {
    if (!isEdit && selectedPO && selectedPO._id !== poPrefilledId) {
      setFormData((prev) => ({
        ...prev,
        vendor: selectedPO.vendor?._id || selectedPO.vendor || "",
        discount: prev.discount || 0,
        shippingCost: prev.shippingCost || 0,
      }));
      const remainingItems = (selectedPO.items || [])
        .map((it) => {
          const remaining = Math.max(
            0,
            (Number(it.orderedQty) || 0) - (Number(it.receivedQty) || 0),
          );
          return {
            poItemId: it._id,
            product: it.product?._id || it.product || "",
            variantId: it.variantId || "",
            variantTitle: it.variantTitle || "",
            name: it.name || "",
            sku: it.sku || "",
            orderedQty: it.orderedQty || 0,
            receivedQty: remaining,
            unitCost: it.unitCost ?? 0,
            taxRate: it.taxRate ?? 0,
          };
        })
        .filter((it) => it.receivedQty > 0);

      setItems(
        remainingItems.length > 0
          ? remainingItems
          : (selectedPO.items || []).map((it) => ({
              poItemId: it._id,
              product: it.product?._id || it.product || "",
              variantId: it.variantId || "",
              variantTitle: it.variantTitle || "",
              name: it.name || "",
              sku: it.sku || "",
              orderedQty: it.orderedQty || 0,
              receivedQty: 0,
              unitCost: it.unitCost ?? 0,
              taxRate: it.taxRate ?? 0,
            })),
      );
      setPoPrefilledId(selectedPO._id);
    }
  }, [isEdit, selectedPO, poPrefilledId]);

  const productMap = useMemo(() => {
    const map = new Map();
    products.forEach((p) => map.set(p._id, p));
    return map;
  }, [products]);

  const totals = useMemo(() => {
    let subtotal = 0;
    let tax = 0;
    items.forEach((it) => {
      const qty = Math.max(0, Number(it.receivedQty) || 0);
      const cost = Math.max(0, Number(it.unitCost) || 0);
      const rate = Math.max(0, Number(it.taxRate) || 0);
      const lineBase = qty * cost;
      const lineTax = round2((lineBase * rate) / 100);
      subtotal += lineBase;
      tax += lineTax;
    });
    subtotal = round2(subtotal);
    tax = round2(tax);
    const discount = Math.max(0, round2(formData.discount));
    const shipping = Math.max(0, round2(formData.shippingCost));
    const total = Math.max(0, round2(subtotal + tax + shipping - discount));
    return { subtotal, tax, discount, shipping, total };
  }, [items, formData.discount, formData.shippingCost]);

  const saveMutation = useMutation({
    mutationFn: async ({ payload, confirmNow }) => {
      if (isEdit) {
        const res = await apiClient.put(ENDPOINTS.GRN_BY_ID(id), payload);
        if (confirmNow && res.data.status === "draft") {
          const confirmed = await apiClient.post(ENDPOINTS.GRN_CONFIRM(id));
          return confirmed.data;
        }
        return res.data;
      }
      const res = await apiClient.post(ENDPOINTS.GRNS, {
        ...payload,
        confirmNow,
      });
      return res.data;
    },
    onSuccess: (saved, variables) => {
      toast.success(
        variables.confirmNow
          ? "GRN confirmed and inventory updated"
          : isEdit
            ? "GRN updated"
            : "GRN saved as draft",
      );
      invalidateOnGRNMutation(queryClient);
      navigate(`/grns/${saved._id || id}`);
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Failed to save GRN");
    },
  });

  const handlePOSelect = (poId) => {
    setFormData((prev) => ({ ...prev, purchaseOrder: poId }));
    if (!poId) {
      setPoPrefilledId("");
      setItems([emptyGRNItem()]);
    }
  };

  const handleProductChange = (idx, productId) => {
    const prod = productMap.get(productId);
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        if (!prod) {
          return { ...it, product: "", variantId: "", variantTitle: "" };
        }
        return {
          ...it,
          product: prod._id,
          variantId: "",
          variantTitle: "",
          name: prod.name,
          sku: prod.sku || "",
          unitCost: prod.costPrice || prod.price || 0,
        };
      }),
    );
  };

  const handleVariantChange = (idx, variantId) => {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        const prod = productMap.get(it.product);
        const variant = prod?.variants?.find((v) => v._id === variantId);
        if (!variant) {
          return {
            ...it,
            variantId: "",
            variantTitle: "",
            sku: prod?.sku || it.sku,
          };
        }
        return {
          ...it,
          variantId: variant._id,
          variantTitle: variant.title,
          sku: variant.sku || prod?.sku || "",
        };
      }),
    );
  };

  const handleItemField = (idx, field, value) => {
    setItems((prev) =>
      prev.map((it, i) => (i === idx ? { ...it, [field]: value } : it)),
    );
  };

  const submitForm = (confirmNow) => {
    if (!formData.vendor) {
      toast.error("Please select a supplier/vendor");
      return;
    }
    const validItems = items.filter(
      (it) => it.name?.trim() && Number(it.receivedQty) > 0,
    );
    if (validItems.length === 0) {
      toast.error("At least one item must have received quantity > 0");
      return;
    }

    saveMutation.mutate({
      confirmNow,
      payload: {
        purchaseOrder: formData.purchaseOrder || null,
        vendor: formData.vendor,
        receivedDate: formData.receivedDate,
        dueDate: formData.dueDate || undefined,
        supplierInvoiceNumber: formData.supplierInvoiceNumber,
        discount: Number(formData.discount) || 0,
        shippingCost: Number(formData.shippingCost) || 0,
        notes: formData.notes,
        items: validItems.map((it) => ({
          poItemId: it.poItemId || undefined,
          product: it.product || undefined,
          variantId: it.variantId || undefined,
          variantTitle: it.variantTitle || undefined,
          name: it.name,
          sku: it.sku,
          orderedQty: Number(it.orderedQty) || 0,
          receivedQty: Number(it.receivedQty) || 0,
          unitCost: Number(it.unitCost) || 0,
          taxRate: Number(it.taxRate) || 0,
        })),
      },
    });
  };

  if (isEdit && loadingGRN) {
    return <div className="text-white">Loading GRN...</div>;
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex items-center gap-3">
        <button
          onClick={() => navigate("/grns")}
          className="p-2 bg-slate-900 border border-slate-800 rounded text-slate-300 hover:text-white"
        >
          <ArrowLeft size={18} />
        </button>
        <h1 className="text-2xl font-bold text-white">
          {isEdit
            ? `Edit ${existingGRN?.grnNumber || "GRN"}`
            : "Create Goods Received Note (GRN)"}
        </h1>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-lg p-6 grid grid-cols-1 md:grid-cols-3 gap-4">
        {!isEdit && (
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1">
              Link to Purchase Order (Optional)
            </label>
            <select
              value={formData.purchaseOrder}
              onChange={(e) => handlePOSelect(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-white focus:outline-none focus:border-blue-500"
            >
              <option value="">Direct GRN (No PO)</option>
              {openPOs.map((po) => (
                <option key={po._id} value={po._id}>
                  {po.poNumber} — {po.vendor?.name || po.vendorInfo?.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-slate-300 mb-1">
            Supplier / Vendor *
          </label>
          <select
            required
            disabled={Boolean(formData.purchaseOrder)}
            value={formData.vendor}
            onChange={(e) =>
              setFormData({ ...formData, vendor: e.target.value })
            }
            className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-white disabled:opacity-60 focus:outline-none focus:border-blue-500"
          >
            <option value="">Select vendor...</option>
            {vendors.map((v) => (
              <option key={v._id} value={v._id}>
                {v.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-300 mb-1">
            Supplier Bill / Invoice #
          </label>
          <input
            type="text"
            value={formData.supplierInvoiceNumber}
            onChange={(e) =>
              setFormData({
                ...formData,
                supplierInvoiceNumber: e.target.value,
              })
            }
            placeholder="e.g. SUP-INV-4091"
            className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-white focus:outline-none focus:border-blue-500"
          />
        </div>

        <DateInput
          label="Received Date"
          name="receivedDate"
          value={formData.receivedDate}
          onChange={(e) =>
            setFormData({ ...formData, receivedDate: e.target.value })
          }
          required
        />

        <DateInput
          label="Payment Due Date"
          name="dueDate"
          value={formData.dueDate}
          onChange={(e) =>
            setFormData({ ...formData, dueDate: e.target.value })
          }
        />
      </div>

      {/* Received Items */}
      <div className="bg-slate-900 border border-slate-800 rounded-lg p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">Received Items</h2>
          <button
            type="button"
            onClick={() => setItems((prev) => [...prev, emptyGRNItem()])}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-blue-400 rounded border border-slate-700 text-sm"
          >
            <Plus size={16} />
            Add Item
          </button>
        </div>

        <div className="space-y-3">
          {items.map((item, idx) => {
            const selectedProduct = productMap.get(item.product);
            const variants = selectedProduct?.variants || [];
            const lineBase =
              (Number(item.receivedQty) || 0) * (Number(item.unitCost) || 0);
            const lineTotal = round2(
              lineBase + (lineBase * (Number(item.taxRate) || 0)) / 100,
            );

            return (
              <div
                key={idx}
                className="bg-slate-950 border border-slate-800 rounded-lg p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
              >
                <div className="md:col-span-3">
                  <label className="block text-xs text-slate-400 mb-1">
                    Product (for stock update)
                  </label>
                  <select
                    value={item.product}
                    onChange={(e) => handleProductChange(idx, e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-2 text-sm text-white"
                  >
                    <option value="">Custom / Select Product</option>
                    {products.map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.name} {p.sku ? `(${p.sku})` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                {variants.length > 0 ? (
                  <div className="md:col-span-2">
                    <label className="block text-xs text-slate-400 mb-1">
                      Variant
                    </label>
                    <select
                      value={item.variantId}
                      onChange={(e) => handleVariantChange(idx, e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-2 text-sm text-white"
                    >
                      <option value="">Select variant</option>
                      {variants.map((v) => (
                        <option key={v._id} value={v._id}>
                          {v.title} (Stock: {v.stockQuantity ?? 0})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="md:col-span-2">
                    <label className="block text-xs text-slate-400 mb-1">
                      Item Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={item.name}
                      onChange={(e) =>
                        handleItemField(idx, "name", e.target.value)
                      }
                      placeholder="Item name"
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-2 text-sm text-white"
                    />
                  </div>
                )}

                <div className="md:col-span-1">
                  <label className="block text-xs text-slate-400 mb-1">
                    Ordered
                  </label>
                  <input
                    type="number"
                    disabled
                    value={item.orderedQty || 0}
                    className="w-full bg-slate-900/50 border border-slate-800 rounded px-2.5 py-2 text-sm text-slate-400"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs text-slate-400 mb-1">
                    Received Qty *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={item.receivedQty}
                    onChange={(e) =>
                      handleItemField(idx, "receivedQty", e.target.value)
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-2 text-sm text-white"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs text-slate-400 mb-1">
                    Unit Cost *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={item.unitCost}
                    onChange={(e) =>
                      handleItemField(idx, "unitCost", e.target.value)
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-2 text-sm text-white"
                  />
                </div>

                <div className="md:col-span-1">
                  <label className="block text-xs text-slate-400 mb-1">
                    Tax %
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={item.taxRate}
                    onChange={(e) =>
                      handleItemField(idx, "taxRate", e.target.value)
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-2 text-sm text-white"
                  />
                </div>

                <div className="md:col-span-1 flex items-center justify-between gap-2 pb-1">
                  <span className="text-sm font-semibold text-white">
                    {formatCurrency(lineTotal, settings)}
                  </span>
                  {items.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setItems((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="p-1.5 text-red-400 hover:bg-red-900/30 rounded"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Notes & Totals */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-6">
          <label className="block text-sm font-medium text-slate-300 mb-2">
            Receiving Notes
          </label>
          <textarea
            rows={4}
            value={formData.notes}
            onChange={(e) =>
              setFormData({ ...formData, notes: e.target.value })
            }
            placeholder="Delivery condition, damaged items, batch remarks..."
            className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-white text-sm"
          />
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-lg p-6 space-y-3">
          <div className="flex justify-between text-sm text-slate-300">
            <span>Subtotal</span>
            <span>{formatCurrency(totals.subtotal, settings)}</span>
          </div>
          <div className="flex justify-between text-sm text-slate-300">
            <span>Tax</span>
            <span>{formatCurrency(totals.tax, settings)}</span>
          </div>
          <div className="flex items-center justify-between text-sm text-slate-300">
            <span>Shipping Cost</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={formData.shippingCost}
              onChange={(e) =>
                setFormData({ ...formData, shippingCost: e.target.value })
              }
              className="w-32 bg-slate-950 border border-slate-700 rounded px-2.5 py-1 text-right text-white"
            />
          </div>
          <div className="flex items-center justify-between text-sm text-slate-300">
            <span>Discount</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={formData.discount}
              onChange={(e) =>
                setFormData({ ...formData, discount: e.target.value })
              }
              className="w-32 bg-slate-950 border border-slate-700 rounded px-2.5 py-1 text-right text-white"
            />
          </div>
          <div className="border-t border-slate-800 pt-3 flex justify-between text-lg font-bold text-white">
            <span>Total Payable</span>
            <span>{formatCurrency(totals.total, settings)}</span>
          </div>

          <div className="pt-4 flex flex-wrap gap-3 justify-end">
            <button
              type="button"
              onClick={() => navigate("/grns")}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saveMutation.isPending}
              onClick={() => submitForm(false)}
              className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 rounded font-medium disabled:opacity-50"
            >
              <Save size={16} />
              Save as Draft
            </button>
            <button
              type="button"
              disabled={saveMutation.isPending}
              onClick={() => submitForm(true)}
              className="flex items-center gap-2 px-5 py-2 bg-green-600 hover:bg-green-700 text-white rounded font-medium disabled:opacity-50"
            >
              <PackageCheck size={16} />
              Confirm & Receive Stock
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default GRNForm;
