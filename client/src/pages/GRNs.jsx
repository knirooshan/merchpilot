import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import apiClient from "../api/apiClient";
import { ENDPOINTS } from "../config/api";
import { Plus, Eye, Edit, Trash2, DollarSign } from "lucide-react";
import { Link } from "react-router-dom";
import { useSelector } from "react-redux";
import toast from "react-hot-toast";
import { formatCurrency } from "../utils/currency";
import { formatDate } from "../utils/date";
import SearchBar from "../components/SearchBar";
import FilterBar from "../components/FilterBar";
import Pagination from "../components/Pagination";
import SupplierPaymentModal from "../components/SupplierPaymentModal";
import SearchableSelect from "../components/SearchableSelect";
import { useDebounce } from "../utils/useDebounce";
import {
  invalidateOnGRNMutation,
  invalidateOnSupplierPaymentMutation,
} from "../lib/queryInvalidation";
import { canDelete } from "../utils/permissions";
import { searchVendorsApi } from "../utils/selectHelpers";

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

const GRNs = () => {
  const { user } = useSelector((state) => state.auth);
  const { data: settings } = useSelector((state) => state.settings);
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 350);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [filters, setFilters] = useState({
    status: "all",
    paymentStatus: "all",
    vendor: "all",
    overdueOnly: false,
    startDate: "",
    endDate: "",
  });

  const [payingGRN, setPayingGRN] = useState(null);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, filters]);

  const queryParams = {
    page,
    limit: pageSize,
    ...(debouncedSearch?.trim() ? { search: debouncedSearch.trim() } : {}),
    ...(filters.status !== "all" ? { status: filters.status } : {}),
    ...(filters.paymentStatus !== "all"
      ? { paymentStatus: filters.paymentStatus }
      : {}),
    ...(filters.vendor !== "all" ? { vendor: filters.vendor } : {}),
    ...(filters.overdueOnly ? { overdueOnly: "true" } : {}),
    ...(filters.startDate ? { startDate: filters.startDate } : {}),
    ...(filters.endDate ? { endDate: filters.endDate } : {}),
  };

  const {
    data: grnsData,
    isLoading,
    isFetching,
    error,
  } = useQuery({
    queryKey: ["grns", queryParams],
    queryFn: async () => {
      const res = await apiClient.get(ENDPOINTS.GRNS, { params: queryParams });
      return res.data;
    },
    placeholderData: (previousData) => previousData,
  });

  const grns = Array.isArray(grnsData) ? grnsData : grnsData?.data || [];
  const summary = grnsData?.summary || {
    totalBilled: 0,
    totalPaid: 0,
    totalOutstanding: 0,
    overdueCount: 0,
  };
  const totalItems = Array.isArray(grnsData)
    ? grnsData.length
    : grnsData?.total || 0;
  const totalPages = Array.isArray(grnsData)
    ? Math.ceil(grnsData.length / pageSize) || 1
    : grnsData?.pages || 1;

  const deleteMutation = useMutation({
    mutationFn: async (id) => {
      await apiClient.delete(ENDPOINTS.GRN_BY_ID(id));
    },
    onSuccess: () => {
      toast.success("GRN deleted");
      invalidateOnGRNMutation(queryClient);
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Failed to delete GRN");
    },
  });

  const paymentMutation = useMutation({
    mutationFn: async (payload) => {
      const res = await apiClient.post(ENDPOINTS.SUPPLIER_PAYMENTS, payload);
      return res.data;
    },
    onSuccess: () => {
      toast.success("Supplier payment recorded");
      setPayingGRN(null);
      invalidateOnSupplierPaymentMutation(queryClient);
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Failed to record payment");
    },
  });

  const handleDelete = (id) => {
    if (window.confirm("Delete this GRN?")) {
      deleteMutation.mutate(id);
    }
  };

  const resetFilters = () => {
    setSearch("");
    setFilters({
      status: "all",
      paymentStatus: "all",
      vendor: "all",
      overdueOnly: false,
      startDate: "",
      endDate: "",
    });
  };

  const hasActiveFilters = () =>
    Boolean(
      search ||
        filters.status !== "all" ||
        filters.paymentStatus !== "all" ||
        filters.vendor !== "all" ||
        filters.overdueOnly ||
        filters.startDate ||
        filters.endDate,
    );

  if (isLoading) return <div className="text-white">Loading GRNs...</div>;

  if (error && !grnsData) {
    return (
      <div className="p-6 bg-red-900/20 border border-red-800 text-red-400 rounded-lg">
        <p className="font-semibold">Failed to load GRNs</p>
        <p className="text-sm mt-1">
          {error.response?.data?.message || error.message}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold text-white">
            GRNs & Supplier Payables
          </h1>
          {isFetching && !isLoading && (
            <span className="text-xs text-blue-400 bg-blue-950/60 border border-blue-800/60 px-2 py-0.5 rounded animate-pulse">
              Refreshing...
            </span>
          )}
        </div>
        <Link
          to="/grns/create"
          className="flex items-center px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors"
        >
          <Plus className="mr-2 h-5 w-5" />
          New GRN
        </Link>
      </div>

      {/* Payable Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-4">
          <p className="text-xs text-slate-400 uppercase">Total Billed</p>
          <p className="text-xl font-bold text-white mt-1">
            {formatCurrency(summary.totalBilled || 0, settings)}
          </p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-4">
          <p className="text-xs text-slate-400 uppercase">Total Paid</p>
          <p className="text-xl font-bold text-green-400 mt-1">
            {formatCurrency(summary.totalPaid || 0, settings)}
          </p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-4">
          <p className="text-xs text-slate-400 uppercase">
            Outstanding Payables
          </p>
          <p className="text-xl font-bold text-amber-400 mt-1">
            {formatCurrency(summary.totalOutstanding || 0, settings)}
          </p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-4">
          <p className="text-xs text-slate-400 uppercase">Overdue Bills</p>
          <p className="text-xl font-bold text-red-400 mt-1">
            {summary.overdueCount || 0}
          </p>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="space-y-4">
        <SearchBar
          value={search}
          onChange={setSearch}
          placeholder="Search GRN #, supplier bill #, PO #, or supplier..."
        />

        <FilterBar showReset={hasActiveFilters()} onReset={resetFilters}>
          <div className="flex items-center gap-2">
            <label className="text-sm text-slate-400">GRN Status:</label>
            <select
              value={filters.status}
              onChange={(e) =>
                setFilters({ ...filters, status: e.target.value })
              }
              className="bg-slate-950 border border-slate-700 text-white rounded px-3 py-1 text-sm"
            >
              <option value="all">All</option>
              <option value="draft">Draft</option>
              <option value="confirmed">Confirmed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-sm text-slate-400">Payment:</label>
            <select
              value={filters.paymentStatus}
              onChange={(e) =>
                setFilters({ ...filters, paymentStatus: e.target.value })
              }
              className="bg-slate-950 border border-slate-700 text-white rounded px-3 py-1 text-sm"
            >
              <option value="all">All</option>
              <option value="unpaid">Unpaid</option>
              <option value="partially_paid">Partially Paid</option>
              <option value="paid">Paid</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-sm text-slate-400">Supplier:</label>
            <SearchableSelect
              value={filters.vendor}
              onChange={(val) =>
                setFilters({ ...filters, vendor: val || "all" })
              }
              loadOptions={(q) => searchVendorsApi(user?.token, q, 15)}
              fixedOptions={[{ value: "all", label: "All Suppliers" }]}
              placeholder="All Suppliers"
              searchPlaceholder="Search suppliers..."
              isClearable={false}
              className="w-48"
              buttonClassName="py-1 px-3 text-sm h-8"
            />
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={filters.overdueOnly}
              onChange={(e) =>
                setFilters({ ...filters, overdueOnly: e.target.checked })
              }
              className="rounded border-slate-700 bg-slate-950"
            />
            Overdue Only
          </label>

          <div className="flex items-center gap-2">
            <label className="text-sm text-slate-400">From:</label>
            <input
              type="date"
              value={filters.startDate}
              onChange={(e) =>
                setFilters({ ...filters, startDate: e.target.value })
              }
              className="bg-slate-950 border border-slate-700 text-white rounded px-3 py-1 text-sm"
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
              className="bg-slate-950 border border-slate-700 text-white rounded px-3 py-1 text-sm"
            />
          </div>
        </FilterBar>
      </div>

      {/* Table */}
      <div className="bg-slate-900 shadow rounded-lg overflow-hidden border border-slate-800">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-800">
            <thead className="bg-slate-950">
              <tr>
                <th className="px-5 py-3 text-left text-xs font-medium text-slate-400 uppercase">
                  GRN #
                </th>
                <th className="px-5 py-3 text-left text-xs font-medium text-slate-400 uppercase">
                  Supplier
                </th>
                <th className="px-5 py-3 text-left text-xs font-medium text-slate-400 uppercase">
                  PO #
                </th>
                <th className="px-5 py-3 text-left text-xs font-medium text-slate-400 uppercase">
                  Bill # / Due
                </th>
                <th className="px-5 py-3 text-right text-xs font-medium text-slate-400 uppercase">
                  Total
                </th>
                <th className="px-5 py-3 text-right text-xs font-medium text-slate-400 uppercase">
                  Balance Due
                </th>
                <th className="px-5 py-3 text-left text-xs font-medium text-slate-400 uppercase">
                  Status
                </th>
                <th className="px-5 py-3 text-right text-xs font-medium text-slate-400 uppercase">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {grns.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-6 py-10 text-center text-slate-500"
                  >
                    No GRNs found.
                  </td>
                </tr>
              ) : (
                grns.map((grn) => {
                  const grnBalanceDue = Math.max(
                    0,
                    Math.round(
                      ((grn.total || 0) - (grn.amountPaid || 0)) * 100,
                    ) / 100,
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
                    <tr key={grn._id} className="hover:bg-slate-800/40">
                      <td className="px-5 py-4 whitespace-nowrap text-sm">
                        <Link
                          to={`/grns/${grn._id}`}
                          className="text-blue-400 hover:underline font-semibold"
                        >
                          {grn.grnNumber}
                        </Link>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {formatDate(grn.receivedDate, settings)}
                        </div>
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap text-sm text-slate-200">
                        {grn.vendor?.name || grn.vendorInfo?.name || "-"}
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap text-sm">
                        {grn.purchaseOrder ? (
                          <Link
                            to={`/purchase-orders/${grn.purchaseOrder._id}`}
                            className="text-blue-400 hover:underline"
                          >
                            {grn.purchaseOrder.poNumber}
                          </Link>
                        ) : (
                          <span className="text-slate-500 text-xs">Direct</span>
                        )}
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap text-sm">
                        <div className="text-slate-300">
                          {grn.supplierInvoiceNumber || "-"}
                        </div>
                        {grn.dueDate && (
                          <div
                            className={`text-xs mt-0.5 ${
                              isOverdue ? "text-red-400 font-semibold" : "text-slate-500"
                            }`}
                          >
                            Due {formatDate(grn.dueDate, settings)}
                            {isOverdue ? " (Overdue)" : ""}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap text-sm text-right text-white font-medium">
                        {formatCurrency(grn.total || 0, settings)}
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap text-sm text-right font-semibold">
                        <span
                          className={
                            grnBalanceDue > 0
                              ? "text-amber-400"
                              : "text-green-400"
                          }
                        >
                          {formatCurrency(grnBalanceDue, settings)}
                        </span>
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap text-xs">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center leading-tight px-2.5 py-0.5 rounded-full border capitalize font-medium ${
                              GRN_STATUS_STYLES[grn.status] ||
                              GRN_STATUS_STYLES.draft
                            }`}
                          >
                            {grn.status}
                          </span>
                          {grn.status === "confirmed" && (
                            <span
                              className={`inline-flex items-center leading-tight px-2.5 py-0.5 rounded-full border capitalize font-medium ${
                                PAY_STATUS_STYLES[grnPayStatus] ||
                                PAY_STATUS_STYLES.unpaid
                              }`}
                            >
                              {grnPayStatus.replace("_", " ")}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap text-right text-sm">
                        <div className="inline-flex items-center gap-1.5">
                          {grn.status === "confirmed" && grnBalanceDue > 0 && (
                            <button
                              onClick={() => setPayingGRN(grn)}
                              title="Record Supplier Payment"
                              className="p-1.5 text-green-400 hover:bg-green-900/30 rounded"
                            >
                              <DollarSign size={16} />
                            </button>
                          )}
                          <Link
                            to={`/grns/${grn._id}`}
                            title="View GRN"
                            className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded"
                          >
                            <Eye size={16} />
                          </Link>
                          {grn.status === "draft" && (
                            <Link
                              to={`/grns/edit/${grn._id}`}
                              title="Edit Draft GRN"
                              className="p-1.5 text-blue-400 hover:bg-blue-900/30 rounded"
                            >
                              <Edit size={16} />
                            </Link>
                          )}
                          {canDelete(user) && grn.status !== "confirmed" && (
                            <button
                              onClick={() => handleDelete(grn._id)}
                              title="Delete GRN"
                              className="p-1.5 text-red-400 hover:bg-red-900/30 rounded"
                            >
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={page}
          totalPages={totalPages}
          totalItems={totalItems}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          itemName="GRNs"
        />
      </div>

      <SupplierPaymentModal
        isOpen={Boolean(payingGRN)}
        onClose={() => setPayingGRN(null)}
        grn={payingGRN}
        totalDue={Math.max(
          0,
          Math.round(
            ((payingGRN?.total || 0) - (payingGRN?.amountPaid || 0)) * 100,
          ) / 100,
        )}
        isSaving={paymentMutation.isPending}
        onSave={(payload) => paymentMutation.mutate(payload)}
      />
    </div>
  );
};

export default GRNs;
