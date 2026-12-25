import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import apiClient from "../api/apiClient";
import { ENDPOINTS } from "../config/api";
import { useSelector } from "react-redux";
import { formatDate } from "../utils/date";

// Log and track requests from people about their personal data.
// PDPA: answer within 1 month, extendable to 3 months with notice.

const TYPE_LABELS = {
  access: "Access (copy of data)",
  correction: "Correction",
  erasure: "Erasure",
  withdrawal: "Withdraw consent",
  objection: "Objection",
  other: "Other",
};

const STATUS_STYLES = {
  open: "bg-yellow-500/10 text-yellow-400 border-yellow-500/30",
  completed: "bg-green-500/10 text-green-400 border-green-500/30",
  refused: "bg-red-500/10 text-red-400 border-red-500/30",
};

const emptyForm = {
  type: "access",
  subjectName: "",
  subjectContact: "",
  details: "",
  receivedAt: new Date().toISOString().slice(0, 10),
};

const inputClass =
  "mt-1 block w-full bg-slate-950 border border-slate-700 rounded-md py-2 px-3 text-white focus:outline-none focus:ring-blue-600 focus:border-blue-600 sm:text-sm";

const DataRequests = () => {
  const { data: settings } = useSelector((state) => state.settings);
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("open");
  const [form, setForm] = useState(emptyForm);
  const [showForm, setShowForm] = useState(false);

  const { data: requests = [], isLoading } = useQuery({
    queryKey: ["dataRequests", statusFilter],
    queryFn: async () => {
      const { data } = await apiClient.get(ENDPOINTS.DATA_REQUESTS, {
        params: { status: statusFilter },
      });
      return data;
    },
  });

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["dataRequests"] });

  const createMutation = useMutation({
    mutationFn: (payload) => apiClient.post(ENDPOINTS.DATA_REQUESTS, payload),
    onSuccess: () => {
      toast.success("Request logged");
      setForm(emptyForm);
      setShowForm(false);
      refresh();
    },
    onError: (err) =>
      toast.error(err.response?.data?.message || "Could not log the request"),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }) =>
      apiClient.put(ENDPOINTS.DATA_REQUEST_BY_ID(id), payload),
    onSuccess: () => {
      toast.success("Request updated");
      refresh();
    },
    onError: (err) =>
      toast.error(err.response?.data?.message || "Could not update the request"),
  });

  const handleChange = (e) =>
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const handleSubmit = (e) => {
    e.preventDefault();
    createMutation.mutate(form);
  };

  const closeRequest = (request, status) => {
    const outcome = window.prompt(
      status === "refused"
        ? "Why is this request refused? This reason is kept on record."
        : "What was done? (optional)",
      request.outcome || "",
    );
    if (outcome === null) return;
    updateMutation.mutate({ id: request._id, payload: { status, outcome } });
  };

  const extendRequest = (request) => {
    const months = window.prompt(
      "Extend by how many months (1 or 2)? Tell the person before the first month ends.",
      "1",
    );
    if (months === null) return;
    updateMutation.mutate({
      id: request._id,
      payload: { extendMonths: Number(months) },
    });
  };

  const dueDate = (r) => r.extendedDueAt || r.dueAt;
  const isOverdue = (r) => r.status === "open" && new Date(dueDate(r)) < new Date();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Data requests</h1>
          <p className="text-sm text-slate-400">
            Requests from people to see, correct or erase their personal data.
            Each one is due 1 month after it arrives.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-md py-2 px-3 text-white sm:text-sm"
          >
            <option value="open">Open</option>
            <option value="completed">Completed</option>
            <option value="refused">Refused</option>
            <option value="all">All</option>
          </select>
          <button
            onClick={() => setShowForm((v) => !v)}
            className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors"
          >
            {showForm ? "Cancel" : "Log request"}
          </button>
        </div>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-slate-900 shadow rounded-lg p-6 border border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-4"
        >
          <div>
            <label className="block text-sm font-medium text-slate-300">Type</label>
            <select name="type" value={form.type} onChange={handleChange} className={inputClass}>
              {Object.entries(TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-300">Received on</label>
            <input
              type="date"
              name="receivedAt"
              value={form.receivedAt}
              onChange={handleChange}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-300">Person's name</label>
            <input
              name="subjectName"
              value={form.subjectName}
              onChange={handleChange}
              required
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-300">
              Email or phone
            </label>
            <input
              name="subjectContact"
              value={form.subjectContact}
              onChange={handleChange}
              className={inputClass}
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-slate-300">What they asked for</label>
            <textarea
              name="details"
              value={form.details}
              onChange={handleChange}
              rows={3}
              className={inputClass}
            />
          </div>
          <div className="md:col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
            >
              Save request
            </button>
          </div>
        </form>
      )}

      <div className="bg-slate-900 shadow rounded-lg border border-slate-800 overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-800">
          <thead className="bg-slate-950">
            <tr>
              {["Person", "Type", "Received", "Due", "Status", ""].map((h) => (
                <th
                  key={h}
                  className="px-6 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {requests.map((r) => (
              <tr key={r._id}>
                <td className="px-6 py-4 text-sm text-white">
                  <div>{r.subjectName}</div>
                  {r.subjectContact && (
                    <div className="text-xs text-slate-400">{r.subjectContact}</div>
                  )}
                  {r.details && (
                    <div className="text-xs text-slate-500 mt-1">{r.details}</div>
                  )}
                </td>
                <td className="px-6 py-4 text-sm text-slate-300">{TYPE_LABELS[r.type] || r.type}</td>
                <td className="px-6 py-4 text-sm text-slate-300">
                  {formatDate(r.receivedAt, settings)}
                </td>
                <td
                  className={`px-6 py-4 text-sm ${isOverdue(r) ? "text-red-400 font-semibold" : "text-slate-300"}`}
                >
                  {formatDate(dueDate(r), settings)}
                  {r.extendedDueAt && <div className="text-xs text-slate-500">extended</div>}
                </td>
                <td className="px-6 py-4 text-sm">
                  <span
                    className={`px-2 py-1 text-xs rounded border capitalize ${STATUS_STYLES[r.status] || ""}`}
                  >
                    {r.status}
                  </span>
                  {r.outcome && <div className="text-xs text-slate-500 mt-1">{r.outcome}</div>}
                </td>
                <td className="px-6 py-4 text-right text-sm whitespace-nowrap">
                  {r.status === "open" && (
                    <div className="flex justify-end gap-3">
                      {!r.extendedDueAt && (
                        <button
                          onClick={() => extendRequest(r)}
                          className="text-slate-300 hover:text-white"
                        >
                          Extend
                        </button>
                      )}
                      <button
                        onClick={() => closeRequest(r, "completed")}
                        className="text-green-400 hover:text-green-300"
                      >
                        Complete
                      </button>
                      <button
                        onClick={() => closeRequest(r, "refused")}
                        className="text-red-400 hover:text-red-300"
                      >
                        Refuse
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!isLoading && requests.length === 0 && (
          <div className="p-6 text-center text-slate-500">No requests here.</div>
        )}
      </div>
    </div>
  );
};

export default DataRequests;
