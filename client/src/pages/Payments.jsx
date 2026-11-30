import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import apiClient from "../api/apiClient";
import toast from "react-hot-toast";
import { useSelector } from "react-redux";
import { formatCurrency } from "../utils/currency";
import { formatDate } from "../utils/date";
import { Edit, Trash2, Plus } from "lucide-react";
import PaymentModal from "../components/PaymentModal";
import ReasonModal from "../components/ReasonModal";
import SearchBar from "../components/SearchBar";
import FilterBar from "../components/FilterBar";
import Pagination from "../components/Pagination";
import ExportMenu from "../components/ExportMenu";
import SearchableSelect from "../components/SearchableSelect";
import { useDebounce } from "../utils/useDebounce";
import { ENDPOINTS } from "../config/api";
import { invalidateOnPaymentMutation } from "../lib/queryInvalidation";
import { searchCustomersApi } from "../utils/selectHelpers";

const Payments = () => {
  const { user } = useSelector((state) => state.auth);
  const { data: settings } = useSelector((state) => state.settings);
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState(null);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [showReasonModal, setShowReasonModal] = useState(false);
  const [pendingPaymentData, setPendingPaymentData] = useState(null);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 350);
  const [filters, setFilters] = useState({
    method: "all",
    source: "all",
    customer: "all",
    startDate: "",
    endDate: "",
  });

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, filters]);

  const queryParams = {
    page,
    limit: pageSize,
    ...(debouncedSearch?.trim() ? { search: debouncedSearch.trim() } : {}),
    ...(filters.method !== "all" ? { method: filters.method } : {}),
    ...(filters.source !== "all" ? { source: filters.source } : {}),
    ...(filters.customer !== "all" ? { customer: filters.customer } : {}),
    ...(filters.startDate ? { startDate: filters.startDate } : {}),
    ...(filters.endDate ? { endDate: filters.endDate } : {}),
  };

  const {
    data: paymentsData,
    isLoading,
    isFetching,
    error,
  } = useQuery({
    queryKey: ["payments", queryParams],
    queryFn: async () => {
      const res = await apiClient.get(ENDPOINTS.PAYMENTS, {
        params: queryParams,
      });
      return res.data;
    },
    placeholderData: (previousData) => previousData,
  });

  const payments = Array.isArray(paymentsData)
    ? paymentsData
    : paymentsData?.data || [];
  const totalPayments = Array.isArray(paymentsData)
    ? paymentsData.length
    : paymentsData?.total || 0;
  const pages = Array.isArray(paymentsData)
    ? Math.ceil(paymentsData.length / pageSize) || 1
    : paymentsData?.pages || 1;

  const createPaymentMutation = useMutation({
    mutationFn: async (paymentData) => {
      const res = await apiClient.post(ENDPOINTS.PAYMENTS, paymentData);
      return res.data;
    },
    onSuccess: () => {
      toast.success("Payment recorded successfully");
      setIsPaymentModalOpen(false);
      setSelectedPayment(null);
      setSelectedInvoice(null);
      invalidateOnPaymentMutation(queryClient);
    },
    onError: (err) => {
      console.error("Error saving payment:", err);
      toast.error(err.response?.data?.message || "Failed to save payment");
    },
  });

  const updatePaymentMutation = useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await apiClient.put(ENDPOINTS.PAYMENT_BY_ID(id), data);
      return res.data;
    },
    onSuccess: () => {
      toast.success("Payment updated successfully");
      setIsPaymentModalOpen(false);
      setShowReasonModal(false);
      setSelectedPayment(null);
      setSelectedInvoice(null);
      invalidateOnPaymentMutation(queryClient);
    },
    onError: (err) => {
      console.error("Error updating payment:", err);
      toast.error(err.response?.data?.message || "Failed to update payment");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id) => {
      await apiClient.delete(ENDPOINTS.PAYMENT_BY_ID(id));
    },
    onSuccess: () => {
      toast.success("Payment deleted successfully");
      invalidateOnPaymentMutation(queryClient);
    },
    onError: (err) => {
      console.error("Error deleting payment:", err);
      toast.error(err.response?.data?.message || "Failed to delete payment");
    },
  });

  const resetFilters = () => {
    setSearch("");
    setFilters({
      method: "all",
      source: "all",
      customer: "all",
      startDate: "",
      endDate: "",
    });
  };

  const hasActiveFilters = () => {
    return (
      search ||
      filters.method !== "all" ||
      filters.source !== "all" ||
      filters.customer !== "all" ||
      filters.startDate ||
      filters.endDate
    );
  };

  const handleDelete = (id) => {
    if (
      window.confirm(
        "Are you sure you want to delete this payment? This will revert the invoice balance.",
      )
    ) {
      deleteMutation.mutate(id);
    }
  };

  const handleEdit = (payment) => {
    setSelectedPayment(payment);
    setSelectedInvoice({
      _id: payment.invoice?._id,
      customer: payment.customer,
    });
    setIsPaymentModalOpen(true);
  };

  const handleCreate = () => {
    setSelectedPayment(null);
    setSelectedInvoice({
      _id: null,
      customer: null,
    });
    setIsPaymentModalOpen(true);
  };

  const handlePaymentSave = (paymentData) => {
    if (selectedPayment) {
      setPendingPaymentData(paymentData);
      setShowReasonModal(true);
    } else {
      createPaymentMutation.mutate(paymentData);
    }
  };

  const handleConfirmEdit = (reason) => {
    updatePaymentMutation.mutate({
      id: selectedPayment._id,
      data: {
        ...pendingPaymentData,
        editReason: reason,
        editedBy: user.name,
      },
    });
  };

  if (isLoading) return <div className="text-white">Loading payments...</div>;

  if (error && !paymentsData) {
    return (
      <div className="p-6 bg-red-900/20 border border-red-800 text-red-400 rounded-lg">
        <p className="font-semibold">Failed to load payments</p>
        <p className="text-sm mt-1">
          {error.response?.data?.message || error.message}
        </p>
      </div>
    );
  }

  const getStatusColor = (status) => {
    switch (status) {
      case "active":
        return "bg-green-900/50 text-green-400 border border-green-800";
      case "refunded":
        return "bg-yellow-900/50 text-yellow-400 border border-yellow-800";
      case "deleted":
        return "bg-red-900/50 text-red-400 border border-red-800";
      default:
        return "bg-slate-800 text-slate-400 border border-slate-700";
    }
  };

  const fetchPaymentsForExport = async () => {
    const params = {
      ...(debouncedSearch?.trim() ? { search: debouncedSearch.trim() } : {}),
      ...(filters.method !== "all" ? { method: filters.method } : {}),
      ...(filters.source !== "all" ? { source: filters.source } : {}),
      ...(filters.startDate ? { startDate: filters.startDate } : {}),
      ...(filters.endDate ? { endDate: filters.endDate } : {}),
    };
    const res = await apiClient.get(ENDPOINTS.PAYMENTS, { params });
    return Array.isArray(res.data) ? res.data : res.data?.data || [];
  };

  const paymentExportColumns = [
    { key: "date", label: "Date" },
    {
      key: "invoiceNumber",
      label: "Invoice #",
      accessor: (p) => p.invoice?.invoiceNumber || "",
    },
    {
      key: "orderNumber",
      label: "Order #",
      accessor: (p) => p.order?.orderNumber || "",
    },
    {
      key: "customer",
      label: "Customer",
      accessor: (p) =>
        p.customer?.firstName || p.customer?.lastName
          ? `${p.customer.firstName || ""} ${p.customer.lastName || ""}`.trim()
          : p.customer?.billing?.company || "",
    },
    { key: "method", label: "Method" },
    { key: "source", label: "Source" },
    { key: "reference", label: "Reference" },
    { key: "amount", label: "Amount" },
    { key: "status", label: "Status" },
    { key: "notes", label: "Notes" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold text-white">Payments</h1>
          {isFetching && !isLoading && (
            <span className="text-xs text-blue-400 bg-blue-950/60 border border-blue-800/60 px-2 py-0.5 rounded animate-pulse">
              Refreshing...
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <ExportMenu
            filename="payments"
            columns={paymentExportColumns}
            fetchData={fetchPaymentsForExport}
            rootName="payments"
            itemName="payment"
          />
          <button
            onClick={handleCreate}
            className="flex items-center px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors"
          >
            <Plus className="mr-2 h-5 w-5" />
            Create Payment
          </button>
        </div>
      </div>

      {/* Search and Filters */}
      <div className="space-y-4">
        <SearchBar
          value={search}
          onChange={setSearch}
          placeholder="Search payments..."
        />

        <FilterBar showReset={hasActiveFilters()} onReset={resetFilters}>
          <div className="flex items-center gap-2">
            <label className="text-sm text-slate-400">Method:</label>
            <select
              value={filters.method}
              onChange={(e) =>
                setFilters({ ...filters, method: e.target.value })
              }
              className="bg-slate-950 border border-slate-700 text-white rounded px-3 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">All Methods</option>
              <option value="Cash">Cash</option>
              <option value="Card">Card</option>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Cheque">Cheque</option>
              <option value="Check">Check</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-sm text-slate-400">Source:</label>
            <select
              value={filters.source}
              onChange={(e) =>
                setFilters({ ...filters, source: e.target.value })
              }
              className="bg-slate-950 border border-slate-700 text-white rounded px-3 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">All Sources</option>
              <option value="Manual">Manual</option>
              <option value="WooCommerce">WooCommerce</option>
              <option value="POS">POS</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-sm text-slate-400">Customer:</label>
            <SearchableSelect
              value={filters.customer}
              onChange={(val) =>
                setFilters({ ...filters, customer: val || "all" })
              }
              loadOptions={(q) => searchCustomersApi(user?.token, q, 15)}
              fixedOptions={[{ value: "all", label: "All Customers" }]}
              placeholder="All Customers"
              searchPlaceholder="Search customers..."
              isClearable={false}
              className="w-48"
              buttonClassName="py-1 px-3 text-sm h-8"
            />
          </div>

          <div className="flex items-center gap-2">
            <label className="text-sm text-slate-400">From:</label>
            <input
              type="date"
              value={filters.startDate}
              onChange={(e) =>
                setFilters({ ...filters, startDate: e.target.value })
              }
              className="bg-slate-950 border border-slate-700 text-white rounded px-3 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex items-center gap-2">
            <label className="text-sm text-slate-400">To:</label>
            <input
              type="date"
              value={filters.endDate}
              onChange={(e) =>
                setFilters({ ...filters, endDate: e.target.value })
              }
              className="bg-slate-950 border border-slate-700 text-white rounded px-3 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </FilterBar>
      </div>

      <div className="bg-slate-900 shadow rounded-lg overflow-hidden border border-slate-800">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-800">
            <thead className="bg-slate-950">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Date
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Invoice
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Customer
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Method
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Source
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Amount
                </th>
                <th className="px-6 py-3 text-center text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Status
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="bg-slate-900 divide-y divide-slate-800">
              {payments.map((payment) => (
                <tr key={payment._id} className="hover:bg-slate-800/50">
                  <td className="px-6 py-4 whitespace-nowrap text-slate-300">
                    {formatDate(payment.date, settings)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-blue-400">
                    {payment.invoice?.invoiceNumber || "-"}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-white">
                    {payment.customer?.firstName || payment.customer?.lastName
                      ? `${payment.customer.firstName || ""} ${payment.customer.lastName || ""
                        }`.trim()
                      : payment.customer?.billing?.company || "N/A"}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-slate-300">
                    {payment.method}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-slate-300">
                    {payment.source}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right font-medium text-white">
                    {formatCurrency(payment.amount, settings)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-center">
                    <span
                      className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${getStatusColor(
                        payment.status
                      )}`}
                    >
                      {payment.status.charAt(0).toUpperCase() +
                        payment.status.slice(1)}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium flex justify-end gap-2">
                    <button
                      onClick={() => handleEdit(payment)}
                      className="text-blue-400 hover:text-blue-300"
                    >
                      <Edit className="h-5 w-5" />
                    </button>
                    {user?.role === "admin" && (
                      <button
                        onClick={() => handleDelete(payment._id)}
                        disabled={deleteMutation.isPending}
                        className="text-red-400 hover:text-red-300 disabled:opacity-50"
                      >
                        <Trash2 className="h-5 w-5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {payments.length === 0 && !isLoading && (
          <div className="p-6 text-center text-slate-500">
            No payments found. Try adjusting your search or filters.
          </div>
        )}
        <Pagination
          currentPage={page}
          totalPages={pages}
          totalItems={totalPayments}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(newSize) => {
            setPageSize(newSize);
            setPage(1);
          }}
          itemName="payments"
        />
      </div>

      {/* Reuse PaymentModal for editing, but we might need to tweak it to pre-fill data */}
      {/* Since PaymentModal is simple, let's just use it. We need to pass initial values though. */}
      {/* The current PaymentModal doesn't accept initial values for editing. We need to update it. */}
      {/* Let's update PaymentModal first to accept initialData */}

      {selectedInvoice && (
        <PaymentModal
          isOpen={isPaymentModalOpen}
          onClose={() => {
            setIsPaymentModalOpen(false);
            setSelectedPayment(null);
            setSelectedInvoice(null);
          }}
          onSave={handlePaymentSave}
          invoice={selectedInvoice}
          totalDue={1000000} // Allow editing to any amount for now
          initialData={selectedPayment}
        />
      )}

      <ReasonModal
        isOpen={showReasonModal}
        onClose={() => {
          setShowReasonModal(false);
          setPendingPaymentData(null);
        }}
        onConfirm={handleConfirmEdit}
        title="Edit Payment Reason"
        message="Please provide a reason for editing this payment."
      />
    </div>
  );
};

export default Payments;
