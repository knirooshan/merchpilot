import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import apiClient from "../api/apiClient";
import { ENDPOINTS } from "../config/api";
import { Plus, Eye, Edit, Trash2, PackageCheck, DollarSign } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import toast from "react-hot-toast";
import { formatCurrency } from "../utils/currency";
import { formatDate } from "../utils/date";
import SearchBar from "../components/SearchBar";
import FilterBar from "../components/FilterBar";
import Pagination from "../components/Pagination";
import SearchableSelect from "../components/SearchableSelect";
import SupplierPaymentModal from "../components/SupplierPaymentModal";
import { useDebounce } from "../utils/useDebounce";
import {
  invalidateOnPOMutation,
  invalidateOnSupplierPaymentMutation,
} from "../lib/queryInvalidation";
import { canDelete } from "../utils/permissions";
import { searchVendorsApi } from "../utils/selectHelpers";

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

const PurchaseOrders = () => {
  const { user } = useSelector((state) => state.auth);
  const { data: settings } = useSelector((state) => state.settings);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 350);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [filters, setFilters] = useState({
    status: "all",
    vendor: "all",
    startDate: "",
    endDate: "",
  });
  const [payingPO, setPayingPO] = useState(null);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, filters]);

  const queryParams = {
    page,
    limit: pageSize,
    ...(debouncedSearch?.trim() ? { search: debouncedSearch.trim() } : {}),
    ...(filters.status !== "all" ? { status: filters.status } : {}),
    ...(filters.vendor !== "all" ? { vendor: filters.vendor } : {}),
    ...(filters.startDate ? { startDate: filters.startDate } : {}),
    ...(filters.endDate ? { endDate: filters.endDate } : {}),
  };

  const {
    data: posData,
    isLoading,
    isFetching,
    error,
  } = useQuery({
    queryKey: ["purchaseOrders", queryParams],
    queryFn: async () => {
      const res = await apiClient.get(ENDPOINTS.PURCHASE_ORDERS, {
        params: queryParams,
      });
      return res.data;
    },
    placeholderData: (previousData) => previousData,
  });

  const purchaseOrders = Array.isArray(posData)
    ? posData
    : posData?.data || [];
  const totalItems = Array.isArray(posData)
    ? posData.length
    : posData?.total || 0;
  const totalPages = Array.isArray(posData)
    ? Math.ceil(posData.length / pageSize) || 1
    : posData?.pages || 1;

  const deleteMutation = useMutation({
    mutationFn: async (id) => {
      await apiClient.delete(ENDPOINTS.PURCHASE_ORDER_BY_ID(id));
    },
    onSuccess: () => {
      toast.success("Purchase Order deleted");
      invalidateOnPOMutation(queryClient);
    },
    onError: (err) => {
      toast.error(
        err.response?.data?.message || "Failed to delete Purchase Order",
      );
    },
  });

  const paymentMutation = useMutation({
    mutationFn: async (payload) => {
      const res = await apiClient.post(ENDPOINTS.SUPPLIER_PAYMENTS, payload);
      return res.data;
    },
    onSuccess: () => {
      toast.success("Supplier payment recorded");
      setPayingPO(null);
      invalidateOnSupplierPaymentMutation(queryClient);
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Failed to record payment");
    },
  });

  const handleDelete = (id) => {
    if (window.confirm("Delete this Purchase Order?")) {
      deleteMutation.mutate(id);
    }
  };

  const resetFilters = () => {
    setSearch("");
    setFilters({ status: "all", vendor: "all", startDate: "", endDate: "" });
  };

  const hasActiveFilters = () =>
    Boolean(
      search ||
        filters.status !== "all" ||
        filters.vendor !== "all" ||
        filters.startDate ||
        filters.endDate,
    );

  if (isLoading)
    return <div className="text-white">Loading purchase orders...</div>;

  if (error && !posData) {
    return (
      <div className="p-6 bg-red-900/20 border border-red-800 text-red-400 rounded-lg">
        <p className="font-semibold">Failed to load purchase orders</p>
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
          <h1 className="text-2xl font-bold text-white">Purchase Orders</h1>
          {isFetching && !isLoading && (
            <span className="text-xs text-blue-400 bg-blue-950/60 border border-blue-800/60 px-2 py-0.5 rounded animate-pulse">
              Refreshing...
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/grns/create"
            className="flex items-center px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded transition-colors"
          >
            <PackageCheck className="mr-2 h-4 w-4 text-green-400" />
            Direct GRN
          </Link>
          <Link
            to="/purchase-orders/create"
            className="flex items-center px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors"
          >
            <Plus className="mr-2 h-5 w-5" />
            Create PO
          </Link>
        </div>
      </div>

      <div className="space-y-4">
        <SearchBar
          value={search}
          onChange={setSearch}
          placeholder="Search PO #, reference, or supplier..."
        />

        <FilterBar showReset={hasActiveFilters()} onReset={resetFilters}>
          <div className="flex items-center gap-2">
            <label className="text-sm text-slate-400">Status:</label>
            <select
              value={filters.status}
              onChange={(e) =>
                setFilters({ ...filters, status: e.target.value })
              }
              className="bg-slate-950 border border-slate-700 text-white rounded px-3 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">All Status</option>
              <option value="draft">Draft</option>
              <option value="sent">Sent</option>
              <option value="partially_received">Partially Received</option>
              <option value="received">Received</option>
              <option value="cancelled">Cancelled</option>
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
                  PO #
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Supplier
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">
                  PO Date
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Expected
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Total / Due
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Status
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="bg-slate-900 divide-y divide-slate-800">
              {purchaseOrders.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-6 py-10 text-center text-slate-500"
                  >
                    No purchase orders found.
                  </td>
                </tr>
              ) : (
                purchaseOrders.map((po) => {
                  const balanceDue =
                    po.balanceDue !== undefined
                      ? po.balanceDue
                      : Math.max(0, (po.total || 0) - (po.amountPaid || 0));
                  const payStatus =
                    po.paymentStatus ||
                    (balanceDue <= 0.005 && (po.total || 0) > 0
                      ? "paid"
                      : (po.amountPaid || 0) > 0
                        ? "partially_paid"
                        : "unpaid");
                  return (
                    <tr key={po._id} className="hover:bg-slate-800/40">
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-white">
                        <Link
                          to={`/purchase-orders/${po._id}`}
                          className="text-blue-400 hover:underline"
                        >
                          {po.poNumber}
                        </Link>
                        {po.reference && (
                          <div className="text-xs text-slate-500 font-normal">
                            Ref: {po.reference}
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-200">
                        {po.vendor?.name || po.vendorInfo?.name || "-"}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-400">
                        {formatDate(po.poDate, settings)}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-400">
                        {po.expectedDate
                          ? formatDate(po.expectedDate, settings)
                          : "-"}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-right">
                        <div className="font-semibold text-white">
                          {formatCurrency(po.total || 0, settings)}
                        </div>
                        {balanceDue > 0 && po.status !== "cancelled" && (
                          <div className="text-xs text-amber-400">
                            Due: {formatCurrency(balanceDue, settings)}
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-xs space-y-1">
                        <div>
                          <span
                            className={`px-2.5 py-0.5 rounded-full border capitalize font-medium ${
                              PO_STATUS_STYLES[po.status] ||
                              PO_STATUS_STYLES.draft
                            }`}
                          >
                            {(po.status || "draft").replace("_", " ")}
                          </span>
                        </div>
                        {po.status !== "cancelled" && (
                          <div>
                            <span
                              className={`px-2 py-0.5 rounded-full border capitalize font-medium ${
                                PAY_STATUS_STYLES[payStatus] ||
                                PAY_STATUS_STYLES.unpaid
                              }`}
                            >
                              {payStatus.replace("_", " ")}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right text-sm">
                        <div className="inline-flex items-center gap-2">
                          {po.status !== "cancelled" && balanceDue > 0 && (
                            <button
                              onClick={() => setPayingPO(po)}
                              title="Record Supplier Payment"
                              className="p-1.5 text-emerald-400 hover:bg-emerald-900/30 rounded transition-colors"
                            >
                              <DollarSign size={16} />
                            </button>
                          )}
                          {["sent", "partially_received"].includes(
                            po.status,
                          ) && (
                            <button
                              onClick={() =>
                                navigate("/grns/create", {
                                  state: { purchaseOrderId: po._id },
                                })
                              }
                              title="Receive Goods (Create GRN)"
                              className="p-1.5 text-green-400 hover:bg-green-900/30 rounded transition-colors"
                            >
                              <PackageCheck size={16} />
                            </button>
                          )}
                          <Link
                            to={`/purchase-orders/${po._id}`}
                            title="View PO"
                            className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded transition-colors"
                          >
                            <Eye size={16} />
                          </Link>
                          {["draft", "sent"].includes(po.status) && (
                            <Link
                              to={`/purchase-orders/edit/${po._id}`}
                              title="Edit PO"
                              className="p-1.5 text-blue-400 hover:bg-blue-900/30 rounded transition-colors"
                            >
                              <Edit size={16} />
                            </Link>
                          )}
                          {canDelete(user) && (
                            <button
                              onClick={() => handleDelete(po._id)}
                              title="Delete PO"
                              className="p-1.5 text-red-400 hover:bg-red-900/30 rounded transition-colors"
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
          itemName="purchase orders"
        />
      </div>

      <SupplierPaymentModal
        isOpen={Boolean(payingPO)}
        onClose={() => setPayingPO(null)}
        purchaseOrder={payingPO}
        totalDue={
          payingPO?.balanceDue !== undefined
            ? payingPO.balanceDue
            : Math.max(
                0,
                (payingPO?.total || 0) - (payingPO?.amountPaid || 0),
              )
        }
        isSaving={paymentMutation.isPending}
        onSave={(payload) => paymentMutation.mutate(payload)}
      />
    </div>
  );
};

export default PurchaseOrders;
