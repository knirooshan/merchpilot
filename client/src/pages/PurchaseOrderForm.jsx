import { useState, useEffect, useMemo, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSelector } from "react-redux";
import apiClient from "../api/apiClient";
import { ENDPOINTS } from "../config/api";
import { ArrowLeft, Plus, Trash2, Save } from "lucide-react";
import toast from "react-hot-toast";
import DateInput from "../components/DateInput";
import SearchableSelect from "../components/SearchableSelect";
import { formatCurrency } from "../utils/currency";
import { invalidateOnPOMutation } from "../lib/queryInvalidation";
import {
  searchVendorsApi,
  fetchVendorByIdApi,
  searchProductsApi,
  fetchProductByIdApi,
  formatVendorOption,
  formatProductOption,
} from "../utils/selectHelpers";

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const emptyItem = () => ({
  product: "",
  productLabel: "",
  variants: [],
  variantId: "",
  variantTitle: "",
  name: "",
  sku: "",
  description: "",
  orderedQty: 1,
  unitCost: 0,
  taxRate: 0,
});

const PurchaseOrderForm = () => {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useSelector((state) => state.auth);
  const { data: settings } = useSelector((state) => state.settings);

  const [formData, setFormData] = useState({
    vendor: "",
    poDate: new Date().toISOString().split("T")[0],
    expectedDate: "",
    reference: "",
    status: "draft",
    discount: 0,
    shippingCost: 0,
    notes: "",
    terms: "",
  });
  const [selectedVendorOpt, setSelectedVendorOpt] = useState(null);
  const [items, setItems] = useState([emptyItem()]);

  const { data: existingPO, isLoading: loadingPO } = useQuery({
    queryKey: ["purchaseOrder", id],
    queryFn: async () => {
      const res = await apiClient.get(ENDPOINTS.PURCHASE_ORDER_BY_ID(id));
      return res.data;
    },
    enabled: isEdit,
  });

  useEffect(() => {
    if (existingPO) {
      setFormData({
        vendor: existingPO.vendor?._id || existingPO.vendor || "",
        poDate: existingPO.poDate
          ? existingPO.poDate.split("T")[0]
          : new Date().toISOString().split("T")[0],
        expectedDate: existingPO.expectedDate
          ? existingPO.expectedDate.split("T")[0]
          : "",
        reference: existingPO.reference || "",
        status: existingPO.status || "draft",
        discount: existingPO.discount || 0,
        shippingCost: existingPO.shippingCost || 0,
        notes: existingPO.notes || "",
        terms: existingPO.terms || "",
      });
      if (existingPO.vendor && typeof existingPO.vendor === "object") {
        setSelectedVendorOpt(formatVendorOption(existingPO.vendor));
      } else if (existingPO.vendorInfo?.name) {
        setSelectedVendorOpt({
          value: existingPO.vendor,
          label: existingPO.vendorInfo.name,
        });
      }
      setItems(
        (existingPO.items || []).map((it) => {
          const prodObj =
            it.product && typeof it.product === "object" ? it.product : null;
          return {
            _id: it._id,
            product: prodObj?._id || it.product || "",
            productLabel: prodObj?.name || it.name || "",
            variants: prodObj?.variants || [],
            variantId: it.variantId || "",
            variantTitle: it.variantTitle || "",
            name: it.name || "",
            sku: it.sku || "",
            description: it.description || "",
            orderedQty: it.orderedQty ?? 1,
            unitCost: it.unitCost ?? 0,
            taxRate: it.taxRate ?? 0,
          };
        }),
      );
    }
  }, [existingPO]);

  const loadVendors = useCallback(
    (q) => searchVendorsApi(user?.token, q, 15),
    [user?.token],
  );
  const fetchVendorById = useCallback(
    (vid) => fetchVendorByIdApi(user?.token, vid),
    [user?.token],
  );
  const loadProducts = useCallback(
    (q) => searchProductsApi(user?.token, q, 15),
    [user?.token],
  );
  const fetchProductById = useCallback(
    (pid) => fetchProductByIdApi(user?.token, pid),
    [user?.token],
  );

  const totals = useMemo(() => {
    let subtotal = 0;
    let tax = 0;
    items.forEach((it) => {
      const qty = Math.max(0, Number(it.orderedQty) || 0);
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
    mutationFn: async (payload) => {
      if (isEdit) {
        const res = await apiClient.put(
          ENDPOINTS.PURCHASE_ORDER_BY_ID(id),
          payload,
        );
        return res.data;
      }
      const res = await apiClient.post(ENDPOINTS.PURCHASE_ORDERS, payload);
      return res.data;
    },
    onSuccess: (saved) => {
      toast.success(
        isEdit ? "Purchase Order updated" : "Purchase Order created",
      );
      invalidateOnPOMutation(queryClient);
      navigate(`/purchase-orders/${saved._id || id}`);
    },
    onError: (err) => {
      toast.error(
        err.response?.data?.message || "Failed to save Purchase Order",
      );
    },
  });

  const handleProductSelect = (idx, productId, opt) => {
    const prod = opt?.product;
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        if (!productId || !prod) {
          return {
            ...it,
            product: "",
            productLabel: "",
            variants: [],
            variantId: "",
            variantTitle: "",
          };
        }
        return {
          ...it,
          product: prod._id,
          productLabel: prod.name,
          variants: prod.variants || [],
          variantId: "",
          variantTitle: "",
          name: prod.name,
          sku: prod.sku || "",
          unitCost: prod.costPrice || prod.price || 0,
        };
      }),
    );
  };

  const handleVariantSelect = (idx, variantId) => {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        const variant = (it.variants || []).find(
          (v) => String(v._id) === String(variantId),
        );
        if (!variant) {
          return {
            ...it,
            variantId: "",
            variantTitle: "",
          };
        }
        return {
          ...it,
          variantId: variant._id,
          variantTitle: variant.title,
          sku: variant.sku || it.sku || "",
        };
      }),
    );
  };

  const handleItemField = (idx, field, value) => {
    setItems((prev) =>
      prev.map((it, i) => (i === idx ? { ...it, [field]: value } : it)),
    );
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.vendor) {
      toast.error("Please select a supplier/vendor");
      return;
    }
    const validItems = items.filter(
      (it) => it.name?.trim() && Number(it.orderedQty) > 0,
    );
    if (validItems.length === 0) {
      toast.error("Add at least one item with quantity > 0");
      return;
    }

    saveMutation.mutate({
      ...formData,
      items: validItems.map((it) => ({
        _id: it._id,
        product: it.product || undefined,
        variantId: it.variantId || undefined,
        variantTitle: it.variantTitle || undefined,
        name: it.name,
        sku: it.sku,
        description: it.description,
        orderedQty: Number(it.orderedQty) || 0,
        unitCost: Number(it.unitCost) || 0,
        taxRate: Number(it.taxRate) || 0,
      })),
    });
  };

  if (isEdit && loadingPO) {
    return <div className="text-white">Loading Purchase Order...</div>;
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate("/purchase-orders")}
            className="p-2 bg-slate-900 border border-slate-800 rounded text-slate-300 hover:text-white"
          >
            <ArrowLeft size={18} />
          </button>
          <h1 className="text-2xl font-bold text-white">
            {isEdit
              ? `Edit ${existingPO?.poNumber || "Purchase Order"}`
              : "Create Purchase Order"}
          </h1>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-6 grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-slate-300 mb-1">
              Supplier / Vendor *
            </label>
            <SearchableSelect
              required
              value={formData.vendor}
              selectedOption={selectedVendorOpt}
              onChange={(val, opt) => {
                setFormData((prev) => ({ ...prev, vendor: val || "" }));
                setSelectedVendorOpt(opt || null);
              }}
              loadOptions={loadVendors}
              fetchOptionById={fetchVendorById}
              placeholder="Select vendor..."
              searchPlaceholder="Search vendors by name, email, or phone..."
              isClearable={false}
            />
          </div>

          <DateInput
            label="PO Date"
            name="poDate"
            value={formData.poDate}
            onChange={(e) =>
              setFormData({ ...formData, poDate: e.target.value })
            }
            required
          />

          <DateInput
            label="Expected Delivery"
            name="expectedDate"
            value={formData.expectedDate}
            onChange={(e) =>
              setFormData({ ...formData, expectedDate: e.target.value })
            }
          />

          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-slate-300 mb-1">
              Reference / Quote #
            </label>
            <input
              type="text"
              value={formData.reference}
              onChange={(e) =>
                setFormData({ ...formData, reference: e.target.value })
              }
              placeholder="Supplier quote or internal ref"
              className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1">
              Status
            </label>
            <select
              value={formData.status}
              onChange={(e) =>
                setFormData({ ...formData, status: e.target.value })
              }
              className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-white focus:outline-none focus:border-blue-500"
            >
              <option value="draft">Draft</option>
              <option value="sent">Sent to Supplier</option>
            </select>
          </div>
        </div>

        {/* Line Items */}
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">Order Items</h2>
            <button
              type="button"
              onClick={() => setItems((prev) => [...prev, emptyItem()])}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-blue-400 rounded border border-slate-700 text-sm"
            >
              <Plus size={16} />
              Add Item
            </button>
          </div>

          <div className="space-y-3">
            {items.map((item, idx) => {
              const variants = item.variants || [];
              const variantOptions = variants.map((v) => ({
                value: v._id,
                label: v.title,
                subtext: `${v.sku ? `SKU: ${v.sku} • ` : ""}Stock: ${v.stockQuantity ?? 0}`,
              }));
              const lineBase =
                (Number(item.orderedQty) || 0) * (Number(item.unitCost) || 0);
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
                      Product (Optional)
                    </label>
                    <SearchableSelect
                      value={item.product}
                      selectedOption={
                        item.product
                          ? formatProductOption({
                              _id: item.product,
                              name: item.productLabel || item.name,
                              sku: item.sku,
                            })
                          : null
                      }
                      onChange={(val, opt) =>
                        handleProductSelect(idx, val, opt)
                      }
                      loadOptions={loadProducts}
                      fetchOptionById={fetchProductById}
                      placeholder="Custom / Search Product"
                      searchPlaceholder="Search product name or SKU..."
                    />
                  </div>

                  {variants.length > 0 ? (
                    <div className="md:col-span-2">
                      <label className="block text-xs text-slate-400 mb-1">
                        Variant
                      </label>
                      <SearchableSelect
                        value={item.variantId}
                        options={variantOptions}
                        initialLabel={item.variantTitle}
                        onChange={(val) => handleVariantSelect(idx, val)}
                        placeholder="Select variant"
                        searchPlaceholder="Search variant..."
                      />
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

                  <div className="md:col-span-2">
                    <label className="block text-xs text-slate-400 mb-1">
                      SKU / Description
                    </label>
                    <input
                      type="text"
                      value={item.sku}
                      onChange={(e) =>
                        handleItemField(idx, "sku", e.target.value)
                      }
                      placeholder="SKU"
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-2 text-sm text-white"
                    />
                  </div>

                  <div className="md:col-span-1">
                    <label className="block text-xs text-slate-400 mb-1">
                      Qty *
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      required
                      value={item.orderedQty}
                      onChange={(e) =>
                        handleItemField(idx, "orderedQty", e.target.value)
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

        {/* Totals & Notes */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-slate-900 border border-slate-800 rounded-lg p-6 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1">
                Notes
              </label>
              <textarea
                rows={3}
                value={formData.notes}
                onChange={(e) =>
                  setFormData({ ...formData, notes: e.target.value })
                }
                placeholder="Delivery instructions or internal notes..."
                className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1">
                Terms & Conditions
              </label>
              <textarea
                rows={3}
                value={formData.terms}
                onChange={(e) =>
                  setFormData({ ...formData, terms: e.target.value })
                }
                placeholder="Payment terms, warranty, delivery SLA..."
                className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-white text-sm"
              />
            </div>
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
              <span>Total</span>
              <span>{formatCurrency(totals.total, settings)}</span>
            </div>

            <div className="pt-4 flex flex-wrap gap-3 justify-end">
              <button
                type="button"
                onClick={() => navigate("/purchase-orders")}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saveMutation.isPending}
                className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded font-medium disabled:opacity-50"
              >
                <Save size={16} />
                {saveMutation.isPending
                  ? "Saving..."
                  : isEdit
                    ? "Update PO"
                    : "Save PO"}
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};

export default PurchaseOrderForm;
