// API Configuration
// API Configuration
const getBaseUrl = () => {
  // If running in browser
  if (typeof window !== "undefined") {
    // Development: Vite default port is 5173, Backend is 5000
    if (window.location.port === "5173") {
      return `${window.location.protocol}//${window.location.hostname}:5000/api`;
    }
    // Production: Backend is served via Nginx proxy at /api on the same domain
    return "/api";
  }
  // Fallback for non-browser envs
  return "https://localhost:5000/api";
};

export const API_URL = getBaseUrl();

// API Endpoints
export const ENDPOINTS = {
  // Tenants
  TENANTS: `${API_URL}/tenants`,
  TENANT_BY_ID: (id) => `${API_URL}/tenants/${id}`,
  TENANT_PASSKEY: (id) => `${API_URL}/tenants/${id}/passkey`,
  TENANT_RESEND_WELCOME: (id) => `${API_URL}/tenants/${id}/resend-welcome`,

  // Auth
  AUTH_LOGIN: `${API_URL}/auth/login`,
  AUTH_LOGOUT: `${API_URL}/auth/logout`,
  AUTH_REGISTER: `${API_URL}/auth/register`,
  AUTH_VERIFY: `${API_URL}/auth/verify`,

  // First Run / Setup
  FIRST_RUN_CHECK: `${API_URL}/first-run/check`,
  FIRST_RUN_SETUP: `${API_URL}/first-run/setup`,
  SETUP_VALIDATE: `${API_URL}/setup/validate`,
  SETUP_COMPLETE: `${API_URL}/setup/complete`,

  // Users
  USERS: `${API_URL}/users`,
  USER_BY_ID: (id) => `${API_URL}/users/${id}`,

  // Dashboard
  DASHBOARD_STATS: `${API_URL}/dashboard/stats`,
  DASHBOARD_CHART: `${API_URL}/dashboard/chart`,
  DASHBOARD_ACTIVITIES: `${API_URL}/dashboard/activities`,

  // Products
  PRODUCTS: `${API_URL}/products`,
  PRODUCT_BY_ID: (id) => `${API_URL}/products/${id}`,
  PRODUCTS_SYNC: `${API_URL}/products/sync`,
  PRODUCT_PUSH_MEDUSA: (id) => `${API_URL}/products/${id}/push-medusa`,
  PRODUCTS_PUSH_MEDUSA_ALL: `${API_URL}/products/push-medusa-all`,
  PRODUCT_TOGGLE_MEDUSA_SYNC: (id) =>
    `${API_URL}/products/${id}/toggle-medusa-sync`,

  // Customers
  CUSTOMERS: `${API_URL}/customers`,
  CUSTOMER_BY_ID: (id) => `${API_URL}/customers/${id}`,
  CUSTOMER_SUMMARY: (id) => `${API_URL}/customers/${id}/summary`,
  CUSTOMER_ANONYMISE: (id) => `${API_URL}/customers/${id}/anonymise`,
  CUSTOMER_EXPORT: (id) => `${API_URL}/customers/${id}/export`,

  // Invoices
  INVOICES: `${API_URL}/invoices`,
  INVOICE_BY_ID: (id) => `${API_URL}/invoices/${id}`,

  // Deliveries
  DELIVERY_QUEUE: `${API_URL}/deliveries/queue`,
  DELIVERY_SEARCH: (invoiceNo) => `${API_URL}/deliveries/search/${invoiceNo}`,
  DELIVERY_UPDATE: (invoiceId) => `${API_URL}/deliveries/invoice/${invoiceId}`,

  // Quotations
  QUOTATIONS: `${API_URL}/quotations`,
  QUOTATION_BY_ID: (id) => `${API_URL}/quotations/${id}`,

  // Orders
  ORDERS: `${API_URL}/orders`,
  ORDERS_SYNC: `${API_URL}/orders/sync`,

  // Expenses
  EXPENSES: `${API_URL}/expenses`,
  EXPENSE_BY_ID: (id) => `${API_URL}/expenses/${id}`,
  EXPENSE_UPLOAD: `${API_URL}/expenses/upload`,

  // Payments
  PAYMENTS: `${API_URL}/payments`,
  PAYMENT_BY_ID: (id) => `${API_URL}/payments/${id}`,

  // Vendors
  VENDORS: `${API_URL}/vendors`,
  VENDOR_BY_ID: (id) => `${API_URL}/vendors/${id}`,
  VENDOR_SUMMARY: (id) => `${API_URL}/vendors/${id}/summary`,

  // Purchase Orders & GRNs & Supplier Payments
  PURCHASE_ORDERS: `${API_URL}/purchase-orders`,
  PURCHASE_ORDER_BY_ID: (id) => `${API_URL}/purchase-orders/${id}`,
  GRNS: `${API_URL}/grns`,
  GRN_BY_ID: (id) => `${API_URL}/grns/${id}`,
  GRN_CONFIRM: (id) => `${API_URL}/grns/${id}/confirm`,
  GRN_CANCEL: (id) => `${API_URL}/grns/${id}/cancel`,
  SUPPLIER_PAYMENTS: `${API_URL}/supplier-payments`,
  SUPPLIER_PAYMENT_BY_ID: (id) => `${API_URL}/supplier-payments/${id}`,

  // Settings
  SETTINGS: `${API_URL}/settings`,
  ADMIN_SETTINGS: `${API_URL}/admin/settings`,

  // Reports
  REPORTS: `${API_URL}/reports`,
  REPORTS_DASHBOARD: `${API_URL}/reports/dashboard`,
  REPORTS_SALES: `${API_URL}/reports/sales`,
  REPORTS_PROFIT_LOSS: `${API_URL}/reports/profit-loss`,
  REPORTS_OUTSTANDING: `${API_URL}/reports/outstanding`,
  REPORTS_TAX: `${API_URL}/reports/tax`,
  REPORTS_PAYABLES: `${API_URL}/reports/payables`,

  // Images
  IMAGES_TO_BASE64: `${API_URL}/images/to-base64`,

  // Email
  EMAIL_SEND: `${API_URL}/email/send`,
  EMAIL_SEND_INVOICE: (id) => `${API_URL}/email/send-invoice/${id}`,
  EMAIL_SEND_QUOTATION: (id) => `${API_URL}/email/send-quotation/${id}`,

  // Invoice specific
  INVOICE_WRITE_OFF: (id) => `${API_URL}/invoices/${id}/write-off`,
  INVOICE_CREDIT_NOTE: (id) => `${API_URL}/invoices/${id}/credit-note`,

  // PDF
  PDF_INVOICE: (id) => `${API_URL}/pdf/invoice/${id}`,
  PDF_QUOTATION: (id) => `${API_URL}/pdf/quotation/${id}`,
  PDF_SALES_REPORT: `${API_URL}/pdf/sales-report`,
  PDF_PROFIT_LOSS_REPORT: `${API_URL}/pdf/profit-loss-report`,
  PDF_OUTSTANDING_REPORT: `${API_URL}/pdf/outstanding-report`,

  //Activity Log
  ACTIVITY_LOGS: `${API_URL}/activity-logs`,

  // Data protection requests
  DATA_REQUESTS: `${API_URL}/data-requests`,
  DATA_REQUEST_BY_ID: (id) => `${API_URL}/data-requests/${id}`,

  //media
  MEDIA_UPLOAD: `${API_URL}/media/upload`,
  MEDIA: `${API_URL}/media`,
  MEDIA_BY_ID: (id) => `${API_URL}/media/${id}`,
};

export default API_URL;
