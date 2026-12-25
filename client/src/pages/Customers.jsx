import { useState, useEffect } from "react";
import { useSelector } from "react-redux";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import apiClient from "../api/apiClient";
import { ENDPOINTS } from "../config/api";
import { Plus, Edit, Trash2, Eye, UserX, Download } from "lucide-react";
import toast from "react-hot-toast";
import CustomerForm from "../components/CustomerForm";
import CustomerDetailModal from "../components/CustomerDetailModal";
import SearchBar from "../components/SearchBar";
import Pagination from "../components/Pagination";
import ExportMenu from "../components/ExportMenu";
import { useDebounce } from "../utils/useDebounce";
import { invalidateOnCustomerMutation } from "../lib/queryInvalidation";

const Customers = () => {
  const { user } = useSelector((state) => state.auth);
  const queryClient = useQueryClient();

  const [showModal, setShowModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [viewingCustomerId, setViewingCustomerId] = useState(null);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 350);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch]);

  const queryParams = {
    page,
    limit: pageSize,
    ...(debouncedSearch?.trim() ? { search: debouncedSearch.trim() } : {}),
  };

  const {
    data: customersData,
    isLoading,
    isFetching,
    error,
  } = useQuery({
    queryKey: ["customers", queryParams],
    queryFn: async () => {
      const res = await apiClient.get(ENDPOINTS.CUSTOMERS, {
        params: queryParams,
      });
      return res.data;
    },
    placeholderData: (previousData) => previousData,
  });

  const customers = Array.isArray(customersData)
    ? customersData
    : customersData?.data || [];
  const totalCustomers = Array.isArray(customersData)
    ? customersData.length
    : customersData?.total || 0;
  const totalPages = Array.isArray(customersData)
    ? Math.ceil(customersData.length / pageSize) || 1
    : customersData?.pages || 1;

  const saveMutation = useMutation({
    mutationFn: async (formData) => {
      if (editingCustomer) {
        return apiClient.put(
          ENDPOINTS.CUSTOMER_BY_ID(editingCustomer._id),
          formData,
        );
      }
      return apiClient.post(ENDPOINTS.CUSTOMERS, formData);
    },
    onSuccess: () => {
      toast.success(
        editingCustomer
          ? "Customer updated successfully"
          : "Customer created successfully",
      );
      closeModal();
      invalidateOnCustomerMutation(queryClient);
    },
    onError: (err) => {
      console.error("Error saving customer:", err);
      toast.error(err.response?.data?.message || "Error saving customer");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id) => {
      await apiClient.delete(ENDPOINTS.CUSTOMER_BY_ID(id));
    },
    onSuccess: () => {
      toast.success("Customer deleted successfully");
      invalidateOnCustomerMutation(queryClient);
    },
    onError: (err) => {
      console.error("Error deleting customer:", err);
      toast.error(err.response?.data?.message || "Error deleting customer");
    },
  });

  const anonymiseMutation = useMutation({
    mutationFn: async (id) => {
      const res = await apiClient.post(ENDPOINTS.CUSTOMER_ANONYMISE(id));
      return res.data;
    },
    onSuccess: (data) => {
      toast.success(data?.message || "Customer anonymised");
      invalidateOnCustomerMutation(queryClient);
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || "Error anonymising customer");
    },
  });

  // Download everything stored about a customer, for an access request
  const handleDownloadData = async (customer) => {
    try {
      const res = await apiClient.get(ENDPOINTS.CUSTOMER_EXPORT(customer._id));
      const blob = new Blob([JSON.stringify(res.data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `customer-data-${customer._id}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not download customer data");
    }
  };

  const handleAnonymise = (id) => {
    if (
      window.confirm(
        "Erase this customer's personal details? Their name, contact details and addresses are removed. Invoices, orders and payments keep their printed details for tax records. This cannot be undone.",
      )
    ) {
      anonymiseMutation.mutate(id);
    }
  };

  const openModal = (customer = null) => {
    setEditingCustomer(customer);
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingCustomer(null);
  };

  const handleSaveCustomer = (formData) => {
    saveMutation.mutate(formData);
  };

  const handleDelete = (id) => {
    if (window.confirm("Are you sure you want to delete this customer?")) {
      deleteMutation.mutate(id);
    }
  };

  const fetchCustomersForExport = async () => {
    const params = {
      ...(debouncedSearch?.trim() ? { search: debouncedSearch.trim() } : {}),
    };
    const res = await apiClient.get(ENDPOINTS.CUSTOMERS, { params });
    return Array.isArray(res.data) ? res.data : res.data?.data || [];
  };

  const customerExportColumns = [
    { key: "firstName", label: "First Name" },
    { key: "lastName", label: "Last Name" },
    { key: "email", label: "Email" },
    {
      key: "phone",
      label: "Phone",
      accessor: (c) => c.billing?.phone || "",
    },
    {
      key: "company",
      label: "Company",
      accessor: (c) => c.billing?.company || c.shipping?.company || "",
    },
    {
      key: "address",
      label: "Address",
      accessor: (c) =>
        [c.billing?.address_1, c.billing?.address_2].filter(Boolean).join(", "),
    },
    {
      key: "city",
      label: "City",
      accessor: (c) => c.billing?.city || c.shipping?.city || "",
    },
    {
      key: "country",
      label: "Country",
      accessor: (c) => c.billing?.country || c.shipping?.country || "",
    },
    { key: "createdAt", label: "Created At" },
  ];

  if (isLoading) return <div className="text-white">Loading customers...</div>;

  if (error && !customersData) {
    return (
      <div className="p-6 bg-red-900/20 border border-red-800 text-red-400 rounded-lg">
        <p className="font-semibold">Failed to load customers</p>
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
          <h1 className="text-2xl font-bold text-white">Customers</h1>
          {isFetching && !isLoading && (
            <span className="text-xs text-blue-400 bg-blue-950/60 border border-blue-800/60 px-2 py-0.5 rounded animate-pulse">
              Refreshing...
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {["admin", "manager"].includes(user?.role) && (
            <ExportMenu
              filename="customers"
              columns={customerExportColumns}
              fetchData={fetchCustomersForExport}
              rootName="customers"
              itemName="customer"
            />
          )}
          <button
            onClick={() => openModal()}
            className="flex items-center px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors"
          >
            <Plus className="mr-2 h-5 w-5" />
            Add Customer
          </button>
        </div>
      </div>

      {/* Search */}
      <SearchBar
        value={search}
        onChange={setSearch}
        placeholder="Search customers by name, email, or phone..."
      />

      <div className="bg-slate-900 shadow rounded-lg overflow-hidden border border-slate-800">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-800">
            <thead className="bg-slate-950">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Name
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Company
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Email
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Phone
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Location
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="bg-slate-900 divide-y divide-slate-800">
              {customers.map((customer) => (
                <tr key={customer._id} className="hover:bg-slate-800/50">
                  <td className="px-6 py-4 whitespace-nowrap font-medium text-white">
                    {customer.firstName || customer.lastName
                      ? `${customer.firstName || ""} ${customer.lastName || ""
                        }`.trim()
                      : customer.billing?.company || "Unnamed"}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-slate-400">
                    {customer.billing?.company || "-"}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-slate-400">
                    {customer.email || "-"}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-slate-400">
                    {customer.billing?.phone || "-"}
                  </td>
                  <td className="px-6 py-4 text-slate-400">
                    {[
                      customer.billing?.address_1,
                      customer.billing?.city,
                      customer.billing?.postcode,
                    ]
                      .filter(Boolean)
                      .join(", ") || "-"}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                    <button
                      onClick={() => setViewingCustomerId(customer._id)}
                      className="text-green-400 hover:text-green-300 mr-3"
                      title="View details"
                    >
                      <Eye className="h-5 w-5" />
                    </button>
                    <button
                      onClick={() => openModal(customer)}
                      className="text-blue-400 hover:text-blue-300 mr-3"
                    >
                      <Edit className="h-5 w-5" />
                    </button>
                    {["admin", "manager"].includes(user?.role) && (
                      <button
                        onClick={() => handleDownloadData(customer)}
                        className="text-slate-300 hover:text-white mr-3"
                        title="Download customer data"
                      >
                        <Download className="h-5 w-5" />
                      </button>
                    )}
                    {user?.role === "admin" && !customer.anonymisedAt && (
                      <button
                        onClick={() => handleAnonymise(customer._id)}
                        disabled={anonymiseMutation.isPending}
                        className="text-amber-400 hover:text-amber-300 mr-3 disabled:opacity-50"
                        title="Erase personal details"
                      >
                        <UserX className="h-5 w-5" />
                      </button>
                    )}
                    {user?.role === "admin" && (
                      <button
                        onClick={() => handleDelete(customer._id)}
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
        {customers.length === 0 && !isLoading && (
          <div className="p-6 text-center text-slate-500">
            No customers found. Try adjusting your search or add a new customer.
          </div>
        )}
        <Pagination
          currentPage={page}
          totalPages={totalPages}
          totalItems={totalCustomers}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(newSize) => {
            setPageSize(newSize);
            setPage(1);
          }}
          itemName="customers"
        />
      </div>

      {/* Modal */}
      {showModal && (
        <CustomerForm
          customer={editingCustomer}
          onClose={closeModal}
          onSave={handleSaveCustomer}
        />
      )}

      {/* Customer Detail Modal */}
      {viewingCustomerId && (
        <CustomerDetailModal
          customerId={viewingCustomerId}
          onClose={() => setViewingCustomerId(null)}
        />
      )}
    </div>
  );
};

export default Customers;
