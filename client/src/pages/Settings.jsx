import { useState, useEffect } from "react";
import { useSelector, useDispatch } from "react-redux";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ENDPOINTS } from "../config/api";
import apiClient from "../api/apiClient";
import { Save, RotateCcw } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { fetchSettings } from "../store/slices/settingsSlice";
import { invalidateOnSettingsMutation } from "../lib/queryInvalidation";
import {
  DEFAULT_DOCUMENT_COLORS,
  getDocumentColors,
} from "../utils/documentColors";

import MediaLibraryModal from "../components/MediaLibraryModal";
import RichTextEditor from "../components/RichTextEditor";
import SearchableSelect from "../components/SearchableSelect";

import { toast } from "react-hot-toast";

const TIMEZONE_OPTIONS = [
  { value: "UTC", label: "UTC+0 - UTC (Coordinated Universal Time)" },
  { value: "Europe/London", label: "UTC+0/+1 - London" },
  { value: "Europe/Paris", label: "UTC+1/+2 - Paris, Berlin, Rome, Madrid" },
  { value: "Europe/Helsinki", label: "UTC+2/+3 - Helsinki, Athens, Cairo" },
  { value: "Europe/Moscow", label: "UTC+3 - Moscow, Nairobi" },
  { value: "Asia/Dubai", label: "UTC+4 - Dubai, Abu Dhabi" },
  { value: "Asia/Karachi", label: "UTC+5 - Karachi, Tashkent" },
  { value: "Asia/Kolkata", label: "UTC+5:30 - India (IST)" },
  { value: "Asia/Kathmandu", label: "UTC+5:45 - Kathmandu (Nepal)" },
  { value: "Asia/Dhaka", label: "UTC+6 - Dhaka, Almaty" },
  { value: "Asia/Rangoon", label: "UTC+6:30 - Yangon (Myanmar)" },
  { value: "Asia/Bangkok", label: "UTC+7 - Bangkok, Jakarta, Hanoi" },
  { value: "Asia/Singapore", label: "UTC+8 - Singapore, Kuala Lumpur, Beijing" },
  { value: "Asia/Tokyo", label: "UTC+9 - Tokyo, Seoul" },
  { value: "Australia/Darwin", label: "UTC+9:30 - Darwin (ACST)" },
  { value: "Australia/Sydney", label: "UTC+10/+11 - Sydney, Melbourne (AEST)" },
  { value: "Pacific/Auckland", label: "UTC+12/+13 - Auckland (NZST)" },
  { value: "Pacific/Midway", label: "UTC-11 - Midway Island, Samoa" },
  { value: "Pacific/Honolulu", label: "UTC-10 - Hawaii (HST)" },
  { value: "America/Anchorage", label: "UTC-9/-8 - Anchorage (AKST)" },
  { value: "America/Los_Angeles", label: "UTC-8/-7 - Los Angeles, Seattle (PST)" },
  { value: "America/Denver", label: "UTC-7/-6 - Denver, Phoenix (MST)" },
  { value: "America/Chicago", label: "UTC-6/-5 - Chicago, Mexico City (CST)" },
  { value: "America/New_York", label: "UTC-5/-4 - New York, Toronto (EST)" },
  { value: "America/Caracas", label: "UTC-4 - Caracas, La Paz" },
  { value: "America/St_Johns", label: "UTC-3:30/-2:30 - St. John's (NST)" },
  { value: "America/Sao_Paulo", label: "UTC-3/-2 - São Paulo, Buenos Aires" },
  { value: "Atlantic/South_Georgia", label: "UTC-2 - South Georgia" },
  { value: "Atlantic/Azores", label: "UTC-1/0 - Azores" },
];

const CURRENCY_OPTIONS = [
  { value: "USD", label: "USD - US Dollar" },
  { value: "EUR", label: "EUR - Euro" },
  { value: "GBP", label: "GBP - British Pound" },
  { value: "INR", label: "INR - Indian Rupee" },
  { value: "AUD", label: "AUD - Australian Dollar" },
  { value: "CAD", label: "CAD - Canadian Dollar" },
  { value: "JPY", label: "JPY - Japanese Yen" },
  { value: "CNY", label: "CNY - Chinese Yuan" },
  { value: "AED", label: "AED - UAE Dirham" },
  { value: "LKR", label: "LKR - Sri Lankan Rupee" },
];

const Settings = () => {
  const queryClient = useQueryClient();
  const { user } = useSelector((state) => state.auth);
  const { data: settings, loading: settingsLoading } = useSelector(
    (state) => state.settings,
  );
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [message, setMessage] = useState("");
  const [showMediaLibrary, setShowMediaLibrary] = useState(false);

  const [formData, setFormData] = useState({
    storeName: "",
    website: "",
    registrationNo: "",
    taxIdNo: "",
    logo: "",
    address: { street: "", city: "", zip: "", country: "" },
    contact: { phone: "", email: "" },
    smtp: { host: "", port: 587, user: "", pass: "", secure: false },
    bank: { accountName: "", accountNumber: "", bankName: "", branch: "" },
    currency: { code: "USD", symbol: "$", position: "before" },
    tax: {
      rate: 0,
      label: "Tax",
      defaultMethod: "exclusive",
      registered: false,
    },
    dateTime: { dateFormat: "MM/DD/YYYY", timeFormat: "12h", timezone: "UTC" },
    terms: { invoice: "", quotation: "", deliveryReceipt: "" },
    privacy: { noticeUrl: "", noticeText: "" },
    documentColors: { ...DEFAULT_DOCUMENT_COLORS },
    ird: { departmentCode: "BR01", placeOfSupply: "" },
    wooCommerce: { url: "", consumerKey: "", consumerSecret: "" },
    medusa: { url: "", apiKey: "", publishableKey: "" },
    modules: { woocommerce: true, pos: true, medusaSync: false },
  });

  useEffect(() => {
    if (user && user.role !== "admin") {
      toast.error("Unauthorized access");
      navigate("/");
    }
  }, [user, navigate]);

  useEffect(() => {
    if (settings) {
      setFormData({
        ...settings,
        documentColors: {
          ...DEFAULT_DOCUMENT_COLORS,
          ...(settings.documentColors || {}),
        },
      });
    }
  }, [settings]);

  const saveMutation = useMutation({
    mutationFn: async (data) => {
      const res = await apiClient.put(ENDPOINTS.SETTINGS, data);
      return res.data;
    },
    onSuccess: () => {
      setMessage("Settings saved successfully!");
      toast.success("Settings saved successfully!");
      dispatch(fetchSettings());
      invalidateOnSettingsMutation(queryClient);
      setTimeout(() => setMessage(""), 3000);
    },
    onError: (err) => {
      const msg = err.response?.data?.message || "Error saving settings";
      setMessage(msg);
      toast.error(msg);
    },
  });

  const handleChange = (e, section = null) => {
    const { name, value, type, checked } = e.target;
    const val = type === "checkbox" ? checked : value;

    if (section) {
      setFormData((prev) => ({
        ...prev,
        [section]: { ...(prev[section] || {}), [name]: val },
      }));
    } else {
      setFormData((prev) => ({ ...prev, [name]: val }));
    }
  };

  const handleLogoSelect = (media) => {
    setFormData((prev) => ({ ...prev, logo: media.url }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setMessage("");
    saveMutation.mutate(formData);
  };

  const saving = saveMutation.isPending;

  if (settingsLoading && !settings)
    return <div className="text-white">Loading settings...</div>;

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold text-white">Store Settings</h1>
        <div className="flex items-center gap-4">
          {user?.role === "admin" && (
            <Link
              to="/activity-log"
              className="px-4 py-2 bg-slate-800 text-white rounded hover:bg-slate-700 transition-colors text-sm font-medium"
            >
              View Activity Log
            </Link>
          )}
          {message && (
            <span
              className={`px-4 py-2 rounded text-sm ${message.includes("Error")
                ? "bg-red-900/50 text-red-200 border border-red-800"
                : "bg-green-900/50 text-green-200 border border-green-800"
                }`}
            >
              {message}
            </span>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* General Info */}
        <div className="bg-slate-900 shadow rounded-lg p-6 border border-slate-800">
          <h2 className="text-lg font-medium text-white mb-4 border-b border-slate-800 pb-2">
            General Information
          </h2>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Store Name
              </label>
              <input
                type="text"
                name="storeName"
                value={formData.storeName}
                onChange={handleChange}
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Website (https://...)
              </label>
              <input
                type="text"
                name="website"
                value={formData.website}
                onChange={handleChange}
                placeholder="https://yourstore.com"
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Registration No.
              </label>
              <input
                type="text"
                name="registrationNo"
                value={formData.registrationNo || ""}
                onChange={handleChange}
                placeholder="Company registration number"
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Tax ID No.
              </label>
              <input
                type="text"
                name="taxIdNo"
                value={formData.taxIdNo || ""}
                onChange={handleChange}
                placeholder="Tax identification number"
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Logo
              </label>
              <div className="flex items-center gap-4">
                {formData.logo && (
                  <div className="h-16 w-16 bg-slate-800 rounded-md overflow-hidden border border-slate-700">
                    <img
                      src={formData.logo}
                      alt="Store Logo"
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setShowMediaLibrary(true)}
                  className="px-4 py-2 bg-slate-800 text-slate-300 rounded-md hover:bg-slate-700 hover:text-white transition-colors text-sm"
                >
                  {formData.logo ? "Change Logo" : "Select Logo"}
                </button>
              </div>
            </div>
          </div>
        </div>

        <MediaLibraryModal
          isOpen={showMediaLibrary}
          onClose={() => setShowMediaLibrary(false)}
          onSelect={handleLogoSelect}
        />

        {/* Address & Contact */}
        <div className="bg-slate-900 shadow rounded-lg p-6 border border-slate-800">
          <h2 className="text-lg font-medium text-white mb-4 border-b border-slate-800 pb-2">
            Address & Contact
          </h2>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Street Address
              </label>
              <input
                type="text"
                name="street"
                value={formData.address.street}
                onChange={(e) => handleChange(e, "address")}
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300">
                City
              </label>
              <input
                type="text"
                name="city"
                value={formData.address.city}
                onChange={(e) => handleChange(e, "address")}
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Phone
              </label>
              <input
                type="text"
                name="phone"
                value={formData.contact.phone}
                onChange={(e) => handleChange(e, "contact")}
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Email
              </label>
              <input
                type="email"
                name="email"
                value={formData.contact.email}
                onChange={(e) => handleChange(e, "contact")}
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
              />
            </div>
          </div>
        </div>

        {/* SMTP Settings */}
        <div className="bg-slate-900 shadow rounded-lg p-6 border border-slate-800">
          <h2 className="text-lg font-medium text-white mb-4 border-b border-slate-800 pb-2">
            SMTP Configuration (Email)
          </h2>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Host
              </label>
              <input
                type="text"
                name="host"
                value={formData.smtp.host}
                onChange={(e) => handleChange(e, "smtp")}
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Port
              </label>
              <input
                type="number"
                name="port"
                value={formData.smtp.port}
                onChange={(e) => handleChange(e, "smtp")}
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300">
                User
              </label>
              <input
                type="text"
                name="user"
                value={formData.smtp.user}
                onChange={(e) => handleChange(e, "smtp")}
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Password
              </label>
              <input
                type="password"
                name="pass"
                value={formData.smtp?.pass || ""}
                onChange={(e) => handleChange(e, "smtp")}
                placeholder={
                  formData.smtp?.hasPass ? "Saved. Leave blank to keep it." : ""
                }
                autoComplete="new-password"
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
              />
            </div>
          </div>
        </div>

        {/* Bank Details */}
        <div className="bg-slate-900 shadow rounded-lg p-6 border border-slate-800">
          <h2 className="text-lg font-medium text-white mb-4 border-b border-slate-800 pb-2">
            Bank Details
          </h2>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Account Name
              </label>
              <input
                type="text"
                name="accountName"
                value={formData.bank.accountName}
                onChange={(e) => handleChange(e, "bank")}
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Account Number
              </label>
              <input
                type="text"
                name="accountNumber"
                value={formData.bank.accountNumber}
                onChange={(e) => handleChange(e, "bank")}
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Bank Name
              </label>
              <input
                type="text"
                name="bankName"
                value={formData.bank.bankName}
                onChange={(e) => handleChange(e, "bank")}
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Branch
              </label>
              <input
                type="text"
                name="branch"
                value={formData.bank.branch}
                onChange={(e) => handleChange(e, "bank")}
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Swift Code
              </label>
              <input
                type="text"
                name="swiftCode"
                value={formData.bank.swiftCode || ""}
                onChange={(e) => handleChange(e, "bank")}
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
              />
            </div>
          </div>
        </div>

        {/* Tax Settings */}
        <div className="bg-slate-900 shadow rounded-lg p-6 border border-slate-800">
          <h2 className="text-lg font-medium text-white mb-4 border-b border-slate-800 pb-2">
            Tax Configuration
          </h2>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Tax Rate (%)
              </label>
              <input
                type="number"
                name="rate"
                min="0"
                max="100"
                step="0.01"
                value={formData.tax.rate}
                onChange={(e) => handleChange(e, "tax")}
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
                placeholder="0"
              />
              <p className="mt-1 text-xs text-slate-400">
                Enter 0 for no tax. Default tax rate applied to transactions.
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Tax Label
              </label>
              <input
                type="text"
                name="label"
                value={formData.tax.label}
                onChange={(e) => handleChange(e, "tax")}
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
                placeholder="Tax"
              />
              <p className="mt-1 text-xs text-slate-400">
                Label shown on invoices (e.g., VAT, GST, Sales Tax)
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Default Tax Method
              </label>
              <select
                name="defaultMethod"
                value={formData.tax.defaultMethod || "exclusive"}
                onChange={(e) => handleChange(e, "tax")}
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
              >
                <option value="exclusive">
                  Exclusive (tax added on top of price)
                </option>
                <option value="inclusive">
                  Inclusive (tax included in price)
                </option>
              </select>
              <p className="mt-1 text-xs text-slate-400">
                Default tax method for new items on invoices and quotations
              </p>
            </div>
            <div className="sm:col-span-2">
              <label className="flex items-center text-sm font-medium text-slate-300">
                <input
                  type="checkbox"
                  name="registered"
                  checked={!!formData.tax.registered}
                  onChange={(e) => handleChange(e, "tax")}
                  className="mr-2 h-4 w-4 rounded border-slate-700 bg-slate-950 text-blue-600 focus:ring-blue-600"
                />
                Registered for VAT / tax
              </label>
              <p className="mt-1 text-xs text-slate-400">
                Only VAT-registered suppliers may issue a "TAX INVOICE" (IRD
                Gazette 2481/22). If unchecked, invoices are titled "INVOICE".
              </p>
            </div>
          </div>
        </div>

        {/* Date & Time Configuration */}
        <div className="bg-slate-900 shadow rounded-lg p-6 border border-slate-800">
          <h2 className="text-lg font-medium text-white mb-4 border-b border-slate-800 pb-2">
            Date & Time Configuration
          </h2>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Date Format
              </label>
              <select
                name="dateFormat"
                value={formData.dateTime?.dateFormat || "MM/DD/YYYY"}
                onChange={(e) => handleChange(e, "dateTime")}
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
              >
                <option value="MM/DD/YYYY">MM/DD/YYYY (e.g. 12/31/2024)</option>
                <option value="DD/MM/YYYY">DD/MM/YYYY (e.g. 31/12/2024)</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD (e.g. 2024-12-31)</option>
                <option value="DD-MM-YYYY">DD-MM-YYYY (e.g. 31-12-2024)</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Time Format
              </label>
              <select
                name="timeFormat"
                value={formData.dateTime?.timeFormat || "12h"}
                onChange={(e) => handleChange(e, "dateTime")}
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
              >
                <option value="12h">12-hour (e.g. 01:30 PM)</option>
                <option value="24h">24-hour (e.g. 13:30)</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-300 mb-1">
                Timezone
              </label>
              <SearchableSelect
                name="timezone"
                value={formData.dateTime?.timezone || "UTC"}
                options={TIMEZONE_OPTIONS}
                onChange={(val) =>
                  handleChange(
                    { target: { name: "timezone", value: val || "UTC" } },
                    "dateTime",
                  )
                }
                placeholder="Select timezone..."
                searchPlaceholder="Search timezone or city..."
                isClearable={false}
              />
              <p className="mt-1 text-xs text-slate-400">
                Used by the server for date range filtering. Defaults to UTC if
                not set.
              </p>
            </div>
          </div>
        </div>

        {/* Document Colors */}
        {(() => {
          const previewColors = getDocumentColors(formData);
          const colorGroups = [
            {
              title: "Invoice",
              primaryKey: "invoicePrimary",
              primaryLabel: "Header & Table Color",
              primaryDesc:
                "Title, invoice number, table header, total bar, and words text.",
              accentKey: "invoiceAccent",
              accentLabel: "Header Line (Accent) Color",
              accentDesc: "Divider line below the invoice header.",
            },
            {
              title: "Proforma Invoice",
              primaryKey: "proformaPrimary",
              primaryLabel: "Header Color",
              primaryDesc: "Title and proforma invoice number.",
              accentKey: "proformaAccent",
              accentLabel: "Header Line (Accent) Color",
              accentDesc: "Divider line below the proforma invoice header.",
            },
            {
              title: "Quotation",
              primaryKey: "quotationPrimary",
              primaryLabel: "Header & Table Color",
              primaryDesc:
                "Title, quotation number, table header, total bar, and words text.",
              accentKey: "quotationAccent",
              accentLabel: "Header Line (Accent) Color",
              accentDesc: "Divider line below the quotation header.",
            },
          ];

          const renderColorField = (key, label, description) => {
            const rawValue =
              formData.documentColors?.[key] ?? DEFAULT_DOCUMENT_COLORS[key];
            const safeSwatch = previewColors[key];

            return (
              <div key={key}>
                <label className="block text-sm font-medium text-slate-300">
                  {label}
                </label>
                <div className="mt-1.5 flex items-center gap-3">
                  <input
                    type="color"
                    aria-label={`${label} picker`}
                    name={key}
                    value={safeSwatch}
                    onChange={(e) => handleChange(e, "documentColors")}
                    className="h-9 w-12 cursor-pointer rounded border border-slate-700 bg-slate-950 p-0.5"
                  />
                  <input
                    type="text"
                    name={key}
                    value={rawValue}
                    onChange={(e) => handleChange(e, "documentColors")}
                    placeholder={DEFAULT_DOCUMENT_COLORS[key]}
                    className="block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white font-mono uppercase focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
                  />
                </div>
                <p className="mt-1 text-xs text-slate-400">{description}</p>
              </div>
            );
          };

          return (
            <div className="bg-slate-900 shadow rounded-lg p-6 border border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4 border-b border-slate-800 pb-2">
                <h2 className="text-lg font-medium text-white">
                  Document Colors (Invoice & Quotation)
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    setFormData((prev) => ({
                      ...prev,
                      documentColors: { ...DEFAULT_DOCUMENT_COLORS },
                    }))
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 text-slate-300 rounded hover:bg-slate-700 hover:text-white transition-colors text-xs font-medium"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset to Defaults
                </button>
              </div>

              <div className="space-y-6">
                {colorGroups.map((group) => (
                  <div
                    key={group.title}
                    className="rounded-md border border-slate-800 bg-slate-950/40 p-4"
                  >
                    <h3 className="text-sm font-semibold text-slate-200 mb-3">
                      {group.title}
                    </h3>
                    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                      {renderColorField(
                        group.primaryKey,
                        group.primaryLabel,
                        group.primaryDesc,
                      )}
                      {renderColorField(
                        group.accentKey,
                        group.accentLabel,
                        group.accentDesc,
                      )}
                    </div>
                  </div>
                ))}

                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                  {renderColorField(
                    "amountWordsBg",
                    "Amount in Words Background",
                    "Highlight box background for Total Amount in Words on invoices & quotations.",
                  )}
                </div>
              </div>

              {/* Compact Live Preview */}
              <div className="mt-6 pt-4 border-t border-slate-800">
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider mb-3">
                  PDF Accent Preview
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="bg-white rounded p-3 border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <span
                        className="text-xs font-bold tracking-widest"
                        style={{ color: previewColors.invoicePrimary }}
                      >
                        TAX INVOICE
                      </span>
                      <span className="text-[11px] text-slate-500">
                        #INV-0001
                      </span>
                    </div>
                    <div
                      className="h-0.5 w-full"
                      style={{ backgroundColor: previewColors.invoiceAccent }}
                    />
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className="px-2 py-1 rounded text-[10px] font-bold flex-1"
                        style={{
                          backgroundColor: previewColors.amountWordsBg,
                          color: previewColors.invoicePrimary,
                        }}
                      >
                        Words Highlight
                      </div>
                      <div
                        className="px-2 py-1 rounded text-[10px] font-bold text-white"
                        style={{
                          backgroundColor: previewColors.invoicePrimary,
                        }}
                      >
                        Total Bar
                      </div>
                    </div>
                  </div>
                  <div className="bg-white rounded p-3 border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <span
                        className="text-xs font-bold tracking-widest"
                        style={{ color: previewColors.proformaPrimary }}
                      >
                        PROFORMA
                      </span>
                      <span className="text-[11px] text-slate-500">
                        #PRO-0001
                      </span>
                    </div>
                    <div
                      className="h-0.5 w-full"
                      style={{ backgroundColor: previewColors.proformaAccent }}
                    />
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className="px-2 py-1 rounded text-[10px] font-bold flex-1"
                        style={{
                          backgroundColor: previewColors.amountWordsBg,
                          color: previewColors.invoicePrimary,
                        }}
                      >
                        Words Highlight
                      </div>
                      <div
                        className="px-2 py-1 rounded text-[10px] font-bold text-white"
                        style={{
                          backgroundColor: previewColors.invoicePrimary,
                        }}
                      >
                        Total Bar
                      </div>
                    </div>
                  </div>
                  <div className="bg-white rounded p-3 border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <span
                        className="text-xs font-bold tracking-widest"
                        style={{ color: previewColors.quotationPrimary }}
                      >
                        QUOTATION
                      </span>
                      <span className="text-[11px] text-slate-500">
                        #QT-0001
                      </span>
                    </div>
                    <div
                      className="h-0.5 w-full"
                      style={{
                        backgroundColor: previewColors.quotationAccent,
                      }}
                    />
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className="px-2 py-1 rounded text-[10px] font-bold flex-1"
                        style={{
                          backgroundColor: previewColors.amountWordsBg,
                          color: previewColors.quotationPrimary,
                        }}
                      >
                        Words Highlight
                      </div>
                      <div
                        className="px-2 py-1 rounded text-[10px] font-bold text-white"
                        style={{
                          backgroundColor: previewColors.quotationPrimary,
                        }}
                      >
                        Total Bar
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Privacy Notice */}
        <div className="bg-slate-900 shadow rounded-lg p-6 border border-slate-800">
          <h2 className="text-lg font-medium text-white mb-1 border-b border-slate-800 pb-2">
            Privacy Notice
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Printed in the footer of invoices, quotations and delivery receipts,
            so customers know how you use their details.
          </p>
          <div className="grid grid-cols-1 gap-6">
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Privacy notice link
              </label>
              <input
                type="url"
                name="noticeUrl"
                value={formData.privacy?.noticeUrl || ""}
                onChange={(e) => handleChange(e, "privacy")}
                placeholder="https://yourstore.com/privacy"
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Short notice (up to 200 characters)
              </label>
              <input
                type="text"
                name="noticeText"
                maxLength={200}
                value={formData.privacy?.noticeText || ""}
                onChange={(e) => handleChange(e, "privacy")}
                placeholder="We use your details only to process and deliver your order."
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
              />
            </div>
          </div>
        </div>

        {/* Terms & Conditions Defaults */}
        <div className="bg-slate-900 shadow rounded-lg p-6 border border-slate-800">
          <h2 className="text-lg font-medium text-white mb-4 border-b border-slate-800 pb-2">
            Default Terms & Conditions
          </h2>
          <div className="space-y-6">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Invoice Terms
              </label>
              <RichTextEditor
                value={formData.terms?.invoice || ""}
                onChange={(val) =>
                  handleChange(
                    { target: { name: "invoice", value: val } },
                    "terms",
                  )
                }
                placeholder="Enter default terms for invoices..."
                className="h-48"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Quotation Terms
              </label>
              <RichTextEditor
                value={formData.terms?.quotation || ""}
                onChange={(val) =>
                  handleChange(
                    { target: { name: "quotation", value: val } },
                    "terms",
                  )
                }
                placeholder="Enter default terms for quotations..."
                className="h-48"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Delivery Receipt Notes
              </label>
              <RichTextEditor
                value={formData.terms?.deliveryReceipt || ""}
                onChange={(val) =>
                  handleChange(
                    { target: { name: "deliveryReceipt", value: val } },
                    "terms",
                  )
                }
                placeholder="Enter default delivery notes..."
                className="h-48"
              />
            </div>
          </div>
        </div>

        {/* Currency Settings */}
        <div className="bg-slate-900 shadow rounded-lg p-6 border border-slate-800">
          <h2 className="text-lg font-medium text-white mb-4 border-b border-slate-800 pb-2">
            Currency Configuration
          </h2>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1">
                Currency Code
              </label>
              <SearchableSelect
                name="code"
                value={formData.currency.code}
                options={CURRENCY_OPTIONS}
                onChange={(val) =>
                  handleChange(
                    { target: { name: "code", value: val || "USD" } },
                    "currency",
                  )
                }
                placeholder="Select currency..."
                searchPlaceholder="Search currency..."
                isClearable={false}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Currency Symbol
              </label>
              <input
                type="text"
                name="symbol"
                value={formData.currency.symbol}
                onChange={(e) => handleChange(e, "currency")}
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
                placeholder="$"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Symbol Position
              </label>
              <select
                name="position"
                value={formData.currency.position}
                onChange={(e) => handleChange(e, "currency")}
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
              >
                <option value="before">Before (e.g., $100)</option>
                <option value="after">After (e.g., 100$)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Feature Modules */}
        <div className="bg-slate-900 shadow rounded-lg p-6 border border-slate-800">
          <h2 className="text-lg font-medium text-white mb-4 border-b border-slate-800 pb-2">
            Feature Modules
          </h2>
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <label className="block text-sm font-medium text-slate-300">
                  WooCommerce Sync
                </label>
                <p className="text-xs text-slate-400 mt-1">
                  Enable syncing products and orders from WooCommerce. When
                  disabled, sync buttons and features will be hidden.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  name="woocommerce"
                  checked={formData.modules?.woocommerce ?? true}
                  onChange={(e) => handleChange(e, "modules")}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
              </label>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <label className="block text-sm font-medium text-slate-300">
                  POS (Point of Sale)
                </label>
                <p className="text-xs text-slate-400 mt-1">
                  Enable the POS module. When disabled, the POS page and
                  navigation will be hidden.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  name="pos"
                  checked={formData.modules?.pos ?? true}
                  onChange={(e) => handleChange(e, "modules")}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
              </label>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <label className="block text-sm font-medium text-slate-300">
                  Medusa Sync
                </label>
                <p className="text-xs text-slate-400 mt-1">
                  Enable pushing products to your Medusa storefront backend.
                  Configure credentials in the Medusa Configuration section
                  below.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  name="medusaSync"
                  checked={formData.modules?.medusaSync ?? false}
                  onChange={(e) => handleChange(e, "modules")}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-purple-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-purple-600"></div>
              </label>
            </div>
          </div>
        </div>

        {/* WooCommerce Settings */}
        {formData.modules?.woocommerce && (
          <div className="bg-slate-900 shadow rounded-lg p-6 border border-slate-800">
            <h2 className="text-lg font-medium text-white mb-4 border-b border-slate-800 pb-2">
              WooCommerce Configuration
            </h2>
            <div className="grid grid-cols-1 gap-6">
              <div>
                <label className="block text-sm font-medium text-slate-300">
                  Store URL
                </label>
                <input
                  type="text"
                  name="url"
                  value={formData.wooCommerce?.url || ""}
                  onChange={(e) => handleChange(e, "wooCommerce")}
                  className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
                  placeholder="https://example.com"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-300">
                  Consumer Key
                </label>
                <input
                  type="text"
                  name="consumerKey"
                  value={formData.wooCommerce?.consumerKey || ""}
                  onChange={(e) => handleChange(e, "wooCommerce")}
                  className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
                  placeholder="ck_..."
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-300">
                  Consumer Secret
                </label>
                <input
                  type="password"
                  name="consumerSecret"
                  value={formData.wooCommerce?.consumerSecret || ""}
                  onChange={(e) => handleChange(e, "wooCommerce")}
                  className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm"
                  placeholder={
                    formData.wooCommerce?.hasConsumerSecret
                      ? "Saved. Leave blank to keep it."
                      : "cs_..."
                  }
                  autoComplete="new-password"
                />
              </div>
            </div>
          </div>
        )}

        {/* Medusa Configuration */}
        {formData.modules?.medusaSync && (
          <div className="bg-slate-900 shadow rounded-lg p-6 border border-slate-800">
            <h2 className="text-lg font-medium text-white mb-4 border-b border-slate-800 pb-2">
              Medusa Configuration
            </h2>
            <div className="grid grid-cols-1 gap-6">
              <div>
                <label className="block text-sm font-medium text-slate-300">
                  Medusa Backend URL
                </label>
                <input
                  type="text"
                  name="url"
                  value={formData.medusa?.url || ""}
                  onChange={(e) => handleChange(e, "medusa")}
                  className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-purple-600 focus:border-purple-600 sm:text-sm"
                  placeholder="https://your-medusa-backend.com"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-300">
                  Admin API Key
                </label>
                <input
                  type="password"
                  name="apiKey"
                  value={formData.medusa?.apiKey || ""}
                  onChange={(e) => handleChange(e, "medusa")}
                  className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-purple-600 focus:border-purple-600 sm:text-sm"
                  placeholder={
                    formData.medusa?.hasApiKey
                      ? "Saved. Leave blank to keep it."
                      : "sk_..."
                  }
                  autoComplete="new-password"
                />
                <p className="mt-1 text-xs text-slate-500">
                  Found in your Medusa admin: Settings → API Keys → Create API
                  Key (secret key).
                </p>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-300">
                  Publishable Key (optional)
                </label>
                <input
                  type="text"
                  name="publishableKey"
                  value={formData.medusa?.publishableKey || ""}
                  onChange={(e) => handleChange(e, "medusa")}
                  className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-purple-600 focus:border-purple-600 sm:text-sm"
                  placeholder="pk_..."
                />
              </div>
            </div>
          </div>
        )}

        {/* IRD Tax Compliance */}
        <div className="bg-slate-900 shadow rounded-lg p-6 border border-amber-800/40">
          <div className="flex items-start gap-3 mb-4 border-b border-slate-800 pb-3">
            <div className="flex-1">
              <h2 className="text-lg font-medium text-amber-400 mb-1">
                🏛️ IRD Tax Compliance (Gazette No. 2481/22)
              </h2>
              <p className="text-xs text-slate-400">
                Mandatory for all Sri Lankan taxpayers effective 1st July 2026.
                Tax Invoice Numbers are auto-generated in the format:{" "}
                <span className="font-mono text-amber-300">
                  YYMMM_DEPT_SERIAL
                </span>{" "}
                (e.g.{" "}
                <span className="font-mono text-amber-300">26JUL_BR01_1</span>)
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Department / Branch Code
              </label>
              <input
                type="text"
                name="departmentCode"
                value={formData.ird?.departmentCode || "BR01"}
                onChange={(e) => handleChange(e, "ird")}
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-amber-600 focus:border-amber-600 sm:text-sm font-mono uppercase"
                placeholder="BR01"
                maxLength={10}
              />
              <p className="mt-1 text-xs text-slate-400">
                Used as the DEPT part of the Tax Invoice Number (e.g. BR01,
                BR03). Max 10 characters.
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300">
                Default Place of Supply
              </label>
              <input
                type="text"
                name="placeOfSupply"
                value={formData.ird?.placeOfSupply || ""}
                onChange={(e) => handleChange(e, "ird")}
                className="mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-amber-600 focus:border-amber-600 sm:text-sm"
                placeholder="e.g. Colombo"
              />
              <p className="mt-1 text-xs text-slate-400">
                Default place of supply printed on invoices. Can be overridden
                per invoice.
              </p>
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="flex items-center px-6 py-3 border border-transparent rounded-md shadow-sm text-base font-medium text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50"
          >
            <Save className="mr-2 h-5 w-5" />
            {saving ? "Saving..." : "Save Settings"}
          </button>
        </div>
      </form>
    </div>
  );
};

export default Settings;
