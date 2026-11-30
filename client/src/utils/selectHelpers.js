import apiClient from "../api/apiClient";
import { ENDPOINTS } from "../config/api";

/**
 * Format a Customer object into a SearchableSelect option.
 */
export const formatCustomerOption = (c) => {
  if (!c) return { value: "", label: "" };

  const name =
    c.firstName || c.lastName
      ? `${c.firstName || ""} ${c.lastName || ""}`.trim()
      : c.billing?.company || "Unnamed Customer";

  const subtextParts = [];
  if (c.email) subtextParts.push(c.email);
  if (c.billing?.phone || c.phone) subtextParts.push(c.billing?.phone || c.phone);
  if (c.billing?.company && name !== c.billing.company) {
    subtextParts.push(c.billing.company);
  }

  return {
    value: c._id,
    label: name,
    subtext: subtextParts.length > 0 ? subtextParts.join(" • ") : null,
    customer: c,
  };
};

/**
 * Format a Vendor object into a SearchableSelect option.
 */
export const formatVendorOption = (v) => {
  if (!v) return { value: "", label: "" };

  const subtextParts = [];
  if (v.contactPerson) subtextParts.push(v.contactPerson);
  if (v.email) subtextParts.push(v.email);
  if (v.phone) subtextParts.push(v.phone);

  return {
    value: v._id,
    label: v.name || "Unnamed Vendor",
    subtext: subtextParts.length > 0 ? subtextParts.join(" • ") : null,
    vendor: v,
  };
};

/**
 * Search vendors on the server (loads 10 records by default).
 */
export const searchVendorsApi = async (token, query = "", limit = 10) => {
  try {
    const params = {
      limit: String(limit),
      paginate: "true",
      ...(query && query.trim() ? { search: query.trim() } : {}),
    };

    const { data } = await apiClient.get(ENDPOINTS.VENDORS, { params });

    const list = Array.isArray(data) ? data : data.data || [];
    return list.map(formatVendorOption);
  } catch (error) {
    console.error("Error searching vendors:", error);
    return [];
  }
};

/**
 * Fetch a single vendor by ID.
 */
export const fetchVendorByIdApi = async (token, id) => {
  if (!id) return null;
  try {
    const { data } = await apiClient.get(ENDPOINTS.VENDOR_BY_ID(id));
    return formatVendorOption(data);
  } catch (error) {
    console.error("Error fetching vendor by id:", error);
    return null;
  }
};

/**
 * Search customers on the server (loads 10 records by default).
 */
export const searchCustomersApi = async (token, query = "", limit = 10) => {
  try {
    const params = {
      limit: String(limit),
      paginate: "true",
      ...(query && query.trim() ? { search: query.trim() } : {}),
    };

    const { data } = await apiClient.get(ENDPOINTS.CUSTOMERS, { params });

    const list = Array.isArray(data) ? data : data.data || [];
    return list.map(formatCustomerOption);
  } catch (error) {
    console.error("Error searching customers:", error);
    return [];
  }
};

/**
 * Fetch a single customer by ID.
 */
export const fetchCustomerByIdApi = async (token, id) => {
  if (!id || id === "0000-0000-0001") {
    if (id === "0000-0000-0001") {
      return {
        value: "0000-0000-0001",
        label: "Walk-in Customer",
        subtext: "Default counter customer",
      };
    }
    return null;
  }
  try {
    const { data } = await apiClient.get(ENDPOINTS.CUSTOMER_BY_ID(id));
    return formatCustomerOption(data);
  } catch (error) {
    console.error("Error fetching customer by id:", error);
    return null;
  }
};

/**
 * Format a Product object into a SearchableSelect option.
 */
export const formatProductOption = (p) => {
  if (!p) return { value: "", label: "" };

  const subtextParts = [];
  if (p.sku) subtextParts.push(`SKU: ${p.sku}`);
  subtextParts.push(`Stock: ${p.stockQuantity ?? 0}`);
  if (p.variants?.length) subtextParts.push(`${p.variants.length} variants`);

  return {
    value: p._id,
    label: p.name || "Unnamed Product",
    subtext: subtextParts.join(" • "),
    product: p,
  };
};

/**
 * Search products on the server.
 */
export const searchProductsApi = async (_token, query = "", limit = 15) => {
  try {
    const params = {
      limit: String(limit),
      paginate: "true",
      ...(query && query.trim() ? { search: query.trim() } : {}),
    };
    const { data } = await apiClient.get(ENDPOINTS.PRODUCTS, { params });
    const list = Array.isArray(data) ? data : data.data || [];
    return list.map(formatProductOption);
  } catch (error) {
    console.error("Error searching products:", error);
    return [];
  }
};

/**
 * Fetch a single product by ID.
 */
export const fetchProductByIdApi = async (_token, id) => {
  if (!id) return null;
  try {
    const { data } = await apiClient.get(ENDPOINTS.PRODUCT_BY_ID(id));
    return formatProductOption(data);
  } catch (error) {
    console.error("Error fetching product by id:", error);
    return null;
  }
};

/**
 * Format a PurchaseOrder object into a SearchableSelect option.
 */
export const formatPurchaseOrderOption = (po) => {
  if (!po) return { value: "", label: "" };

  const vendorName = po.vendor?.name || po.vendorInfo?.name || "Unknown Supplier";
  const statusLabel = (po.status || "draft").replace("_", " ");
  return {
    value: po._id,
    label: `${po.poNumber} — ${vendorName}`,
    subtext: `Status: ${statusLabel}`,
    purchaseOrder: po,
  };
};

/**
 * Search Purchase Orders on the server.
 */
export const searchPurchaseOrdersApi = async (
  _token,
  query = "",
  { status = "", limit = 15 } = {},
) => {
  try {
    const params = {
      limit: String(limit),
      paginate: "true",
      ...(status ? { status } : {}),
      ...(query && query.trim() ? { search: query.trim() } : {}),
    };
    const { data } = await apiClient.get(ENDPOINTS.PURCHASE_ORDERS, { params });
    const list = Array.isArray(data) ? data : data.data || [];
    return list.map(formatPurchaseOrderOption);
  } catch (error) {
    console.error("Error searching purchase orders:", error);
    return [];
  }
};

/**
 * Fetch a single Purchase Order by ID.
 */
export const fetchPurchaseOrderByIdApi = async (_token, id) => {
  if (!id) return null;
  try {
    const { data } = await apiClient.get(ENDPOINTS.PURCHASE_ORDER_BY_ID(id));
    return formatPurchaseOrderOption(data);
  } catch (error) {
    console.error("Error fetching purchase order by id:", error);
    return null;
  }
};
