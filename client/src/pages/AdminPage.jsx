import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Cpu,
  Download,
  Inbox,
  LayoutDashboard,
  LogOut,
  MapPin,
  MessageSquare,
  Plus,
  Printer,
  Search,
  Send,
  ShieldAlert,
  Star,
  Trash2,
  Users,
  Wrench
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { io } from "socket.io-client";
import { API, getStoredToken, request } from "../api";
import { useAuth } from "../auth/AuthContext";
import MetricCard from "../components/MetricCard";
import { STATUS_LABELS, VEHICLE_TYPES } from "../constants/parking";

const SECTIONS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "parking", label: "Parking Areas & Slots", icon: MapPin },
  { id: "support", label: "Support Inbox", icon: Inbox },
  { id: "feedback", label: "Feedback & Ratings", icon: Star },
  { id: "hardware", label: "Hardware & Alerts", icon: Cpu },
  { id: "pricing", label: "Pricing & Audit", icon: Wrench }
];

const STATUS_BADGE = {
  open: "bg-amber-400/10 text-amber-300",
  in_progress: "bg-cyan-400/10 text-cyan-300",
  resolved: "bg-emerald-400/10 text-emerald-300"
};

export default function AdminPage() {
  const { user, logout } = useAuth();
  const [section, setSection] = useState("overview");
  const [filters, setFilters] = useState({ floor: "", date: "", vehicleType: "" });
  const [overview, setOverview] = useState(null);
  const [pricing, setPricing] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);

  const [areas, setAreas] = useState([]);
  const [slots, setSlots] = useState([]);
  const [slotFloorFilter, setSlotFloorFilter] = useState("");
  const [areaForm, setAreaForm] = useState({
    name: "",
    label: "",
    prefix: "",
    initialSlots: 6
  });
  const [newSlotForm, setNewSlotForm] = useState({
    floor: "Basement",
    slotNumber: "",
    slot_id: "",
    location: "",
    distance_from_entrance: 12,
    vehicleType: "car",
    isEV: false
  });

  const [tickets, setTickets] = useState([]);
  const [ticketFilter, setTicketFilter] = useState({ status: "", q: "" });
  const [selectedTicketId, setSelectedTicketId] = useState("");
  const [adminReply, setAdminReply] = useState("");

  const [feedbackData, setFeedbackData] = useState(null);
  const [feedbackFilter, setFeedbackFilter] = useState({ rating: "", q: "" });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [slotAction, setSlotAction] = useState({ slotId: "B-01", status: "maintenance" });

  const loadAdminData = useCallback(async () => {
    setError("");
    const params = new URLSearchParams();
    if (filters.floor) params.set("floor", filters.floor);
    if (filters.date) params.set("date", filters.date);
    if (filters.vehicleType) params.set("vehicleType", filters.vehicleType);

    const ticketParams = new URLSearchParams();
    if (ticketFilter.status) ticketParams.set("status", ticketFilter.status);
    if (ticketFilter.q.trim()) ticketParams.set("q", ticketFilter.q.trim());

    const fbParams = new URLSearchParams();
    if (feedbackFilter.rating) fbParams.set("rating", feedbackFilter.rating);
    if (feedbackFilter.q.trim()) fbParams.set("q", feedbackFilter.q.trim());

    const [overviewData, pricingData, logsData, ticketsData, fbData, areasData, slotsData] =
      await Promise.all([
        request(`/admin/overview?${params.toString()}`),
        request("/admin/pricing"),
        request("/admin/audit-logs"),
        request(`/admin/support/tickets?${ticketParams.toString()}`),
        request(`/admin/feedback?${fbParams.toString()}`),
        request("/slots/areas"),
        request("/slots")
      ]);

    setOverview(overviewData);
    setPricing(pricingData);
    setAuditLogs(logsData);
    setTickets(ticketsData);
    setSelectedTicketId((prev) => prev || ticketsData[0]?._id || "");
    setFeedbackData(fbData);
    setAreas(areasData);
    setSlots(slotsData);
    if (areasData.length && !areasData.some((a) => a.name === newSlotForm.floor)) {
      setNewSlotForm((f) => ({ ...f, floor: areasData[0].name }));
    }
  }, [filters, ticketFilter, feedbackFilter, newSlotForm.floor]);

  useEffect(() => {
    if (user?.role !== "admin") {
      setLoading(false);
      return;
    }
    loadAdminData()
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [user, loadAdminData]);

  useEffect(() => {
    if (user?.role !== "admin") return undefined;
    const socket = io(API.replace(/\/api$/, ""));

    socket.on("support_ticket_created", (created) => {
      setTickets((current) => [created, ...current]);
      setMessage(`New support query: ${created.subject}`);
    });
    socket.on("support_ticket_updated", (updated) => {
      setTickets((current) =>
        current.map((t) => (t._id === updated._id ? updated : t))
      );
    });

    return () => socket.close();
  }, [user]);

  if (user?.role !== "admin") {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-[#07111f] p-6 text-slate-100">
        <div className="card max-w-md p-6 text-center">
          <ShieldAlert className="mx-auto text-rose-400" size={32} />
          <h1 className="mt-3 text-xl font-bold text-white">Admin Access Required</h1>
          <p className="mt-2 text-sm text-slate-400">
            Your account does not have administrator privileges.
          </p>
          <Link
            to="/dashboard"
            className="mt-5 inline-block rounded-xl bg-cyan-400 px-5 py-2.5 text-sm font-bold text-slate-950"
          >
            Return to Dashboard
          </Link>
        </div>
      </main>
    );
  }

  const selectedTicket = tickets.find((t) => t._id === selectedTicketId) || null;

  const sendTicketReply = async (event) => {
    event.preventDefault();
    if (!selectedTicket || !adminReply.trim()) return;
    setError("");
    try {
      const updated = await request(`/support/tickets/${selectedTicket._id}/reply`, {
        method: "POST",
        body: JSON.stringify({ message: adminReply })
      });
      setTickets((current) =>
        current.map((t) => (t._id === updated._id ? updated : t))
      );
      setAdminReply("");
      setMessage("Reply sent to user.");
    } catch (err) {
      setError(err.message);
    }
  };

  const changeTicketStatus = async (id, status) => {
    setError("");
    try {
      const updated = await request(`/admin/support/tickets/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status })
      });
      setTickets((current) =>
        current.map((t) => (t._id === updated._id ? updated : t))
      );
      setMessage(`Ticket status updated to ${status.replace("_", " ")}.`);
    } catch (err) {
      setError(err.message);
    }
  };

  const resolveUnauthorized = async (id) => {
    await request(`/iot/alerts/unauthorized/${id}/resolve`, { method: "PATCH" });
    setMessage("Unauthorized parking alert resolved.");
    await loadAdminData();
  };

  const resolveAnomaly = async (id) => {
    await request(`/iot/anomalies/${id}/resolve`, { method: "PATCH" });
    setMessage("Sensor anomaly resolved.");
    await loadAdminData();
  };

  const updateSlotMaintenance = async (event) => {
    event.preventDefault();
    setError("");
    try {
      await request(`/admin/slots/${slotAction.slotId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: slotAction.status })
      });
      setMessage(`Slot ${slotAction.slotId} updated to ${slotAction.status}.`);
      await loadAdminData();
    } catch (err) {
      setError(err.message);
    }
  };

  const savePricing = async (event) => {
    event.preventDefault();
    setError("");
    try {
      await request("/admin/pricing", {
        method: "PUT",
        body: JSON.stringify(pricing)
      });
      setMessage("Dynamic pricing configuration saved.");
      await loadAdminData();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAddArea = async (event) => {
    event.preventDefault();
    setError("");
    try {
      await request("/admin/areas", {
        method: "POST",
        body: JSON.stringify(areaForm)
      });
      setAreaForm({ name: "", label: "", prefix: "", initialSlots: 6 });
      setMessage("Parking area added.");
      await loadAdminData();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteArea = async (id, name) => {
    setError("");
    try {
      await request(`/admin/areas/${id}`, { method: "DELETE" });
      setMessage(`Parking area "${name}" deleted.`);
      await loadAdminData();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAddSlot = async (event) => {
    event.preventDefault();
    setError("");
    try {
      await request("/admin/slots", {
        method: "POST",
        body: JSON.stringify(newSlotForm)
      });
      setNewSlotForm((f) => ({ ...f, slotNumber: "", slot_id: "", location: "" }));
      setMessage("Parking slot added.");
      await loadAdminData();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleQuickUpdateSlot = async (slotId, status) => {
    setError("");
    try {
      await request(`/admin/slots/${slotId}`, {
        method: "PATCH",
        body: JSON.stringify({ status })
      });
      setMessage(`Slot ${slotId} updated to ${status}.`);
      await loadAdminData();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteSlot = async (slotId) => {
    setError("");
    try {
      await request(`/admin/slots/${slotId}`, { method: "DELETE" });
      setMessage(`Slot ${slotId} deleted.`);
      await loadAdminData();
    } catch (err) {
      setError(err.message);
    }
  };

  const downloadCsv = async () => {
    const params = new URLSearchParams();
    if (filters.floor) params.set("floor", filters.floor);
    if (filters.date) params.set("date", filters.date);
    if (filters.vehicleType) params.set("vehicleType", filters.vehicleType);

    const token = getStoredToken();
    const res = await fetch(`${API}/admin/reports/export?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "smartpark-report.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#07111f] text-slate-100 lg:flex-row">
      <aside className="border-b border-slate-800 bg-slate-950/70 p-5 lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r print:hidden">
        <Link
          to="/dashboard"
          className="mb-6 inline-flex items-center gap-1.5 text-xs text-cyan-300 hover:text-cyan-200"
        >
          <ArrowLeft size={14} /> Back to live dashboard
        </Link>

        <h1 className="text-xl font-bold text-white">
          SmartPark <span className="text-cyan-300">Admin</span>
        </h1>
        <p className="mt-1 text-xs text-slate-400">Operations &amp; Support</p>

        <nav className="mt-6 flex flex-wrap gap-1.5 lg:flex-col">
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition ${
                section === id
                  ? "bg-cyan-400 text-slate-950"
                  : "text-slate-300 hover:bg-slate-900 hover:text-white"
              }`}
            >
              <Icon size={16} />
              {label}
              {id === "support" && overview?.platform?.pendingQueries > 0 && (
                <span className="ml-auto rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] text-white">
                  {overview.platform.pendingQueries}
                </span>
              )}
            </button>
          ))}
        </nav>

        <button
          type="button"
          onClick={logout}
          className="mt-6 inline-flex items-center gap-2 text-xs text-slate-400 hover:text-rose-300"
        >
          <LogOut size={14} /> Sign out
        </button>
      </aside>

      <main className="flex-1 px-5 py-7 lg:px-8">
        <div className="mx-auto max-w-6xl space-y-6">
          <header className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold text-white">
                {SECTIONS.find((s) => s.id === section)?.label}
              </h2>
            </div>

            <div className="flex flex-wrap gap-2 print:hidden">
              <button
                onClick={downloadCsv}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-cyan-400"
              >
                <Download size={14} /> Export CSV
              </button>
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-xl bg-cyan-400 px-4 py-2 text-xs font-bold text-slate-950"
              >
                <Printer size={14} /> Print / PDF
              </button>
            </div>
          </header>

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">
              {error}
            </div>
          )}
          {message && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-300">
              {message}
            </div>
          )}

          {loading || !overview ? (
            <p className="py-12 text-center text-slate-400">Loading admin data...</p>
          ) : (
            <>
              {section === "overview" && (
                <>
                  <section className="card grid gap-3 p-4 sm:grid-cols-3 print:hidden">
                    <select
                      value={filters.floor}
                      onChange={(e) => setFilters({ ...filters, floor: e.target.value })}
                      className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    >
                      <option value="">All floors</option>
                      {areas.map((f) => (
                        <option key={f._id || f.name} value={f.name}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      value={filters.date}
                      onChange={(e) => setFilters({ ...filters, date: e.target.value })}
                      className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                    <select
                      value={filters.vehicleType}
                      onChange={(e) =>
                        setFilters({ ...filters, vehicleType: e.target.value })
                      }
                      className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    >
                      <option value="">All vehicle categories</option>
                      {VEHICLE_TYPES.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </section>

                  <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <MetricCard
                      label="Registered Users"
                      value={overview.platform.totalUsers}
                      icon={Users}
                    />
                    <MetricCard
                      label="Total Reservations"
                      value={overview.platform.totalReservations}
                      icon={CheckCircle2}
                    />
                    <MetricCard
                      label="Occupied / Available"
                      value={`${overview.slots.occupied} / ${overview.slots.available}`}
                      icon={AlertTriangle}
                      accent="text-amber-300"
                    />
                    <MetricCard
                      label="Average User Rating"
                      value={`${overview.platform.averageRating || "—"} ★`}
                      icon={Star}
                      accent="text-amber-300"
                    />
                    <MetricCard
                      label="Total User Queries"
                      value={overview.platform.totalQueries}
                      icon={MessageSquare}
                    />
                    <MetricCard
                      label="Pending Queries"
                      value={overview.platform.pendingQueries}
                      icon={Inbox}
                      accent="text-rose-300"
                    />
                    <MetricCard
                      label="Resolved Queries"
                      value={overview.platform.resolvedQueries}
                      icon={CheckCircle2}
                      accent="text-emerald-300"
                    />
                    <MetricCard
                      label="Today Bookings / Revenue"
                      value={`${overview.today.reservationsCount} · ${pricing?.currency || "INR"} ${overview.today.revenue}`}
                      icon={Wrench}
                      accent="text-emerald-300"
                    />
                  </section>
                </>
              )}

              {section === "parking" && (
                <div className="space-y-6">
                  <div className="grid gap-6 lg:grid-cols-2">
                    <form onSubmit={handleAddArea} className="card space-y-3 p-6">
                      <h3 className="flex items-center gap-2 text-lg font-semibold text-white">
                        <Plus size={18} className="text-cyan-300" />
                        Add Parking Area
                      </h3>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="block text-xs text-slate-300">
                          Area Name (ID)
                          <input
                            required
                            value={areaForm.name}
                            onChange={(e) =>
                              setAreaForm({ ...areaForm, name: e.target.value })
                            }
                            placeholder="e.g. RoofTop"
                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                          />
                        </label>
                        <label className="block text-xs text-slate-300">
                          Display Label
                          <input
                            required
                            value={areaForm.label}
                            onChange={(e) =>
                              setAreaForm({ ...areaForm, label: e.target.value })
                            }
                            placeholder="e.g. RoofTop Deck"
                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                          />
                        </label>
                        <label className="block text-xs text-slate-300">
                          Slot Prefix (1-4 chars)
                          <input
                            required
                            maxLength={4}
                            value={areaForm.prefix}
                            onChange={(e) =>
                              setAreaForm({ ...areaForm, prefix: e.target.value })
                            }
                            placeholder="e.g. R"
                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                          />
                        </label>
                        <label className="block text-xs text-slate-300">
                          Initial Slots
                          <input
                            type="number"
                            min={0}
                            max={60}
                            value={areaForm.initialSlots}
                            onChange={(e) =>
                              setAreaForm({
                                ...areaForm,
                                initialSlots: Number(e.target.value)
                              })
                            }
                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                          />
                        </label>
                      </div>
                      <button className="rounded-xl bg-cyan-400 px-4 py-2 text-xs font-bold text-slate-950">
                        Create Parking Area
                      </button>

                      <div className="border-t border-slate-800 pt-3">
                        <p className="mb-2 text-xs font-semibold text-slate-400">
                          Existing Parking Areas ({areas.length})
                        </p>
                        <div className="space-y-2">
                          {areas.map((a) => (
                            <div
                              key={a._id}
                              className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2 text-xs"
                            >
                              <span>
                                <strong className="text-white">{a.label}</strong> ({a.prefix})
                              </span>
                              <button
                                type="button"
                                onClick={() => handleDeleteArea(a._id, a.name)}
                                className="inline-flex items-center gap-1 text-rose-300 hover:text-rose-200"
                              >
                                <Trash2 size={13} /> Delete
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    </form>

                    <form onSubmit={handleAddSlot} className="card space-y-3 p-6">
                      <h3 className="flex items-center gap-2 text-lg font-semibold text-white">
                        <Plus size={18} className="text-cyan-300" />
                        Add Parking Slot
                      </h3>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="block text-xs text-slate-300">
                          Parking Area
                          <select
                            value={newSlotForm.floor}
                            onChange={(e) =>
                              setNewSlotForm({ ...newSlotForm, floor: e.target.value })
                            }
                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                          >
                            {areas.map((a) => (
                              <option key={a._id} value={a.name}>
                                {a.label} ({a.prefix})
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block text-xs text-slate-300">
                          Slot Number
                          <input
                            required
                            value={newSlotForm.slotNumber}
                            onChange={(e) =>
                              setNewSlotForm({
                                ...newSlotForm,
                                slotNumber: e.target.value
                              })
                            }
                            placeholder="e.g. 37"
                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                          />
                        </label>
                        <label className="block text-xs text-slate-300">
                          Slot ID
                          <input
                            required
                            value={newSlotForm.slot_id}
                            onChange={(e) =>
                              setNewSlotForm({ ...newSlotForm, slot_id: e.target.value })
                            }
                            placeholder="e.g. B-37"
                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                          />
                        </label>
                        <label className="block text-xs text-slate-300">
                          Distance (m)
                          <input
                            type="number"
                            min={0}
                            value={newSlotForm.distance_from_entrance}
                            onChange={(e) =>
                              setNewSlotForm({
                                ...newSlotForm,
                                distance_from_entrance: Number(e.target.value)
                              })
                            }
                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                          />
                        </label>
                        <label className="block text-xs text-slate-300">
                          Vehicle Category
                          <select
                            value={newSlotForm.vehicleType}
                            onChange={(e) =>
                              setNewSlotForm({
                                ...newSlotForm,
                                vehicleType: e.target.value
                              })
                            }
                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                          >
                            {VEHICLE_TYPES.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block text-xs text-slate-300">
                          Location Label
                          <input
                            value={newSlotForm.location}
                            onChange={(e) =>
                              setNewSlotForm({ ...newSlotForm, location: e.target.value })
                            }
                            placeholder="Optional wing/zone"
                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                          />
                        </label>
                      </div>
                      <label className="flex items-center gap-2 text-xs text-sky-300">
                        <input
                          type="checkbox"
                          checked={newSlotForm.isEV}
                          onChange={(e) =>
                            setNewSlotForm({ ...newSlotForm, isEV: e.target.checked })
                          }
                          className="accent-cyan-400"
                        />
                        EV Charging Bay
                      </label>
                      <button className="rounded-xl bg-cyan-400 px-4 py-2 text-xs font-bold text-slate-950">
                        Add Parking Slot
                      </button>
                    </form>
                  </div>

                  <section className="card p-6">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <h3 className="text-lg font-semibold text-white">
                        Manage Parking Slots ({slots.length})
                      </h3>
                      <select
                        value={slotFloorFilter}
                        onChange={(e) => setSlotFloorFilter(e.target.value)}
                        className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                      >
                        <option value="">All Areas</option>
                        {areas.map((a) => (
                          <option key={a._id} value={a.name}>
                            {a.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid max-h-[26rem] gap-2.5 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                      {slots
                        .filter((s) => !slotFloorFilter || s.floor === slotFloorFilter)
                        .map((s) => (
                          <div
                            key={s.slot_id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/50 p-3 text-xs"
                          >
                            <div>
                              <p className="font-semibold text-white">
                                {s.slot_id} · {s.floor}
                              </p>
                              <p className="text-[11px] text-slate-400">
                                {s.vehicleType} {s.isEV ? "· EV" : ""}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <select
                                value={s.status}
                                onChange={(e) =>
                                  handleQuickUpdateSlot(s.slot_id, e.target.value)
                                }
                                className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white"
                              >
                                {Object.entries(STATUS_LABELS).map(([k, lbl]) => (
                                  <option key={k} value={k}>
                                    {lbl}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => handleDeleteSlot(s.slot_id)}
                                aria-label={`Delete ${s.slot_id}`}
                                className="text-rose-400 hover:text-rose-300"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                        ))}
                    </div>
                  </section>
                </div>
              )}

              {section === "support" && (
                <div className="space-y-4">
                  <div className="card flex flex-col gap-3 p-4 sm:flex-row">
                    <label className="relative flex-1">
                      <Search
                        className="absolute left-3 top-2.5 text-slate-500"
                        size={16}
                      />
                      <input
                        value={ticketFilter.q}
                        onChange={(e) =>
                          setTicketFilter({ ...ticketFilter, q: e.target.value })
                        }
                        placeholder="Search by user name, email, or subject..."
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-xs text-white outline-none focus:border-cyan-400"
                      />
                    </label>
                    <select
                      value={ticketFilter.status}
                      onChange={(e) =>
                        setTicketFilter({ ...ticketFilter, status: e.target.value })
                      }
                      className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    >
                      <option value="">All statuses</option>
                      <option value="open">Open</option>
                      <option value="in_progress">In Progress</option>
                      <option value="resolved">Resolved</option>
                    </select>
                  </div>

                  <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
                    <section className="card max-h-[34rem] space-y-2 overflow-y-auto p-4">
                      {tickets.length ? (
                        tickets.map((t) => (
                          <button
                            key={t._id}
                            type="button"
                            onClick={() => setSelectedTicketId(t._id)}
                            className={`w-full rounded-xl border p-3 text-left transition ${
                              selectedTicketId === t._id
                                ? "border-cyan-400/70 bg-cyan-400/5"
                                : "border-slate-800 bg-slate-950/40 hover:border-slate-700"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-sm font-semibold text-white">
                                {t.subject}
                              </p>
                              <span
                                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                  STATUS_BADGE[t.status]
                                }`}
                              >
                                {t.status.replace("_", " ")}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-slate-300">
                              {t.userName} ({t.userEmail})
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              {new Date(t.createdAt).toLocaleString()}
                            </p>
                          </button>
                        ))
                      ) : (
                        <p className="py-8 text-center text-xs text-slate-400">
                          No support queries match these filters.
                        </p>
                      )}
                    </section>

                    <section className="card flex min-h-[34rem] flex-col p-5">
                      {selectedTicket ? (
                        <>
                          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
                            <div>
                              <h3 className="text-lg font-semibold text-white">
                                {selectedTicket.subject}
                              </h3>
                              <p className="text-xs text-slate-400">
                                {selectedTicket.userName} · {selectedTicket.userEmail}
                              </p>
                            </div>
                            <select
                              value={selectedTicket.status}
                              onChange={(e) =>
                                changeTicketStatus(selectedTicket._id, e.target.value)
                              }
                              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                            >
                              <option value="open">Open</option>
                              <option value="in_progress">In Progress</option>
                              <option value="resolved">Resolved</option>
                            </select>
                          </div>

                          <div className="flex-1 space-y-3 overflow-y-auto pr-1">
                            {selectedTicket.messages.map((m) => (
                              <div
                                key={m._id}
                                className={`flex flex-col ${
                                  m.senderRole === "admin"
                                    ? "items-end"
                                    : "items-start"
                                }`}
                              >
                                <div
                                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${
                                    m.senderRole === "admin"
                                      ? "bg-cyan-400/15 text-cyan-100"
                                      : "border border-slate-800 bg-slate-950 text-slate-200"
                                  }`}
                                >
                                  <p className="mb-1 text-[10px] font-semibold uppercase text-slate-400">
                                    {m.senderName} ({m.senderRole}) ·{" "}
                                    {new Date(m.createdAt).toLocaleString()}
                                  </p>
                                  <p>{m.body}</p>
                                </div>
                              </div>
                            ))}
                          </div>

                          <form
                            onSubmit={sendTicketReply}
                            className="mt-4 flex gap-2 border-t border-slate-800 pt-3"
                          >
                            <input
                              value={adminReply}
                              onChange={(e) => setAdminReply(e.target.value)}
                              placeholder="Write an official reply to the user..."
                              className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                            />
                            <button
                              disabled={!adminReply.trim()}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-cyan-300 disabled:opacity-50"
                            >
                              <Send size={14} /> Reply
                            </button>
                          </form>
                        </>
                      ) : (
                        <p className="m-auto text-sm text-slate-400">
                          Select a query to view and reply.
                        </p>
                      )}
                    </section>
                  </div>
                </div>
              )}

              {section === "feedback" && feedbackData && (
                <div className="space-y-6">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="card p-6">
                      <p className="eyebrow">Average Platform Rating</p>
                      <p className="mt-2 text-4xl font-bold text-amber-300">
                        {feedbackData.averageRating || 0} / 5 ★
                      </p>
                      <p className="mt-1 text-xs text-slate-400">
                        Based on {feedbackData.totalCount} submitted review(s)
                      </p>
                    </div>
                    <div className="card space-y-1.5 p-6">
                      {feedbackData.distribution.map((row) => (
                        <div key={row.star} className="flex items-center gap-3 text-xs">
                          <span className="w-10 text-slate-300">{row.star} ★</span>
                          <div className="h-2 flex-1 rounded-full bg-slate-800">
                            <div
                              className="h-full rounded-full bg-amber-400"
                              style={{
                                width: `${
                                  feedbackData.totalCount
                                    ? (row.count / feedbackData.totalCount) * 100
                                    : 0
                                }%`
                              }}
                            />
                          </div>
                          <span className="w-8 text-right text-slate-400">
                            {row.count}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="card flex flex-col gap-3 p-4 sm:flex-row">
                    <input
                      value={feedbackFilter.q}
                      onChange={(e) =>
                        setFeedbackFilter({ ...feedbackFilter, q: e.target.value })
                      }
                      placeholder="Search feedback by user, slot, or comment..."
                      className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
                    />
                    <select
                      value={feedbackFilter.rating}
                      onChange={(e) =>
                        setFeedbackFilter({
                          ...feedbackFilter,
                          rating: e.target.value
                        })
                      }
                      className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    >
                      <option value="">All ratings</option>
                      {[5, 4, 3, 2, 1].map((s) => (
                        <option key={s} value={s}>
                          {s} Stars
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    {feedbackData.items.length ? (
                      feedbackData.items.map((item) => (
                        <article key={item._id} className="card p-5 text-sm">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-white">
                              {item.userName}
                            </span>
                            <span className="text-amber-300">
                              {"★".repeat(item.rating)}
                              {"☆".repeat(5 - item.rating)}
                            </span>
                          </div>
                          {item.comment && (
                            <p className="mt-2 text-slate-300">{item.comment}</p>
                          )}
                          <p className="mt-3 text-xs text-slate-500">
                            {new Date(item.createdAt).toLocaleString()}
                            {item.reservation_id?.bookingCode
                              ? ` · Booking #${item.reservation_id.bookingCode} (${item.reservation_id.slot_id})`
                              : item.slot_id
                                ? ` · Slot ${item.slot_id}`
                                : ""}
                          </p>
                        </article>
                      ))
                    ) : (
                      <p className="text-xs text-slate-400">
                        No feedback entries match these filters.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {section === "hardware" && (
                <div className="grid gap-6 lg:grid-cols-2">
                  <section className="card p-6">
                    <h3 className="text-lg font-semibold text-white">
                      Unauthorized Parking Alerts ({overview.unauthorizedAlerts.length})
                    </h3>
                    <div className="mt-4 space-y-3">
                      {overview.unauthorizedAlerts.length ? (
                        overview.unauthorizedAlerts.map((alert) => (
                          <div
                            key={alert._id}
                            className="flex items-center justify-between rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs"
                          >
                            <div>
                              <p className="font-semibold text-white">
                                Slot {alert.slot_id} ({alert.deviceId})
                              </p>
                              <p className="text-slate-300">
                                Detected {new Date(alert.detectedAt).toLocaleString()}
                              </p>
                            </div>
                            <button
                              onClick={() => resolveUnauthorized(alert._id)}
                              className="rounded-lg bg-rose-500 px-3 py-1.5 font-semibold text-white hover:bg-rose-400"
                            >
                              Resolve
                            </button>
                          </div>
                        ))
                      ) : (
                        <p className="text-xs text-slate-400">
                          No active unauthorized parking alerts.
                        </p>
                      )}
                    </div>
                  </section>

                  <section className="card p-6">
                    <h3 className="text-lg font-semibold text-white">
                      ESP32 Hardware Health ({overview.hardware.onlineDevices} online /{" "}
                      {overview.hardware.offlineDevices} offline)
                    </h3>
                    <div className="mt-4 space-y-3">
                      {overview.hardware.devices.length ? (
                        overview.hardware.devices.map((dev) => (
                          <div
                            key={dev._id}
                            className="rounded-xl border border-slate-800 bg-slate-950/50 p-3 text-xs"
                          >
                            <div className="flex justify-between">
                              <span className="font-semibold text-white">
                                {dev.deviceId}
                              </span>
                              <span
                                className={
                                  dev.status === "online"
                                    ? "text-emerald-300"
                                    : "text-rose-300"
                                }
                              >
                                {dev.status.toUpperCase()}
                              </span>
                            </div>
                            <p className="mt-1 text-slate-400">
                              Slots: {dev.assignedSlots?.join(", ") || "None"} · RSSI:{" "}
                              {dev.rssi ?? "N/A"} dBm
                            </p>
                            <p className="mt-0.5 text-slate-500">
                              Last heartbeat:{" "}
                              {new Date(dev.lastHeartbeat).toLocaleString()}
                            </p>
                          </div>
                        ))
                      ) : (
                        <p className="text-xs text-slate-400">
                          No ESP32 devices have checked in yet.
                        </p>
                      )}
                    </div>

                    {overview.hardware.unresolvedAnomalies.length > 0 && (
                      <div className="mt-5 border-t border-slate-800 pt-4">
                        <p className="mb-2 text-xs font-semibold text-amber-300">
                          Sensor Anomalies
                        </p>
                        <div className="space-y-2">
                          {overview.hardware.unresolvedAnomalies.map((a) => (
                            <div
                              key={a._id}
                              className="flex items-center justify-between rounded-lg border border-amber-500/20 bg-amber-500/5 p-2.5 text-xs"
                            >
                              <span>
                                {a.slot_id}: {a.anomaly_type} ({a.severity})
                              </span>
                              <button
                                onClick={() => resolveAnomaly(a._id)}
                                className="text-cyan-300 hover:underline"
                              >
                                Resolve
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </section>
                </div>
              )}

              {section === "pricing" && (
                <div className="space-y-6">
                  <div className="grid gap-6 lg:grid-cols-2">
                    {pricing && (
                      <form onSubmit={savePricing} className="card space-y-3 p-6">
                        <h3 className="text-lg font-semibold text-white">
                          Dynamic Pricing Configuration
                        </h3>
                        <div className="grid gap-3 sm:grid-cols-2">
                          {[
                            ["baseRatePerHour", "Base rate / hr"],
                            ["peakMultiplier", "Peak multiplier"],
                            ["weekendMultiplier", "Weekend multiplier"],
                            ["evFlatFee", "EV flat fee"],
                            ["gracePeriodMinutes", "No-show grace (min)"],
                            ["unpaidExpiryMinutes", "Unpaid expiry (min)"]
                          ].map(([key, label]) => (
                            <label key={key} className="block text-xs text-slate-300">
                              {label}
                              <input
                                type="number"
                                step="0.05"
                                value={pricing[key]}
                                onChange={(e) =>
                                  setPricing({
                                    ...pricing,
                                    [key]: Number(e.target.value)
                                  })
                                }
                                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                              />
                            </label>
                          ))}
                        </div>
                        <button className="rounded-xl bg-cyan-400 px-4 py-2 text-xs font-bold text-slate-950">
                          Save Pricing Policy
                        </button>
                      </form>
                    )}

                    <form
                      onSubmit={updateSlotMaintenance}
                      className="card space-y-3 p-6"
                    >
                      <h3 className="text-lg font-semibold text-white">
                        Slot Maintenance Override
                      </h3>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="block text-xs text-slate-300">
                          Slot ID (e.g. B-01)
                          <input
                            type="text"
                            required
                            value={slotAction.slotId}
                            onChange={(e) =>
                              setSlotAction({ ...slotAction, slotId: e.target.value })
                            }
                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                          />
                        </label>
                        <label className="block text-xs text-slate-300">
                          Target Status
                          <select
                            value={slotAction.status}
                            onChange={(e) =>
                              setSlotAction({ ...slotAction, status: e.target.value })
                            }
                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                          >
                            <option value="maintenance">Maintenance</option>
                            <option value="available">Available</option>
                            <option value="offline">Offline</option>
                          </select>
                        </label>
                      </div>
                      <button className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-white hover:border-cyan-400">
                        Update Slot Status
                      </button>
                    </form>
                  </div>

                  <section className="card p-6">
                    <h3 className="mb-3 text-lg font-semibold text-white">
                      Recent Admin Audit Logs
                    </h3>
                    {auditLogs.length ? (
                      <div className="space-y-2 text-xs">
                        {auditLogs.slice(0, 12).map((log) => (
                          <div
                            key={log._id}
                            className="flex flex-wrap justify-between border-b border-slate-800 py-2 text-slate-300"
                          >
                            <span>
                              <strong className="text-white">{log.action}</strong> on{" "}
                              {log.targetType} ({log.targetId}) by {log.actorEmail}
                            </span>
                            <span className="text-slate-500">
                              {new Date(log.createdAt).toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">No audit entries yet.</p>
                    )}
                  </section>
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
