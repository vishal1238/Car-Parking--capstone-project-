import { ArrowLeft, LifeBuoy, Send, Star } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { io } from "socket.io-client";
import { API, request } from "../api";

const STATUS_BADGE = {
  open: "bg-amber-400/10 text-amber-300",
  in_progress: "bg-cyan-400/10 text-cyan-300",
  resolved: "bg-emerald-400/10 text-emerald-300"
};

export default function SupportPage() {
  const [tickets, setTickets] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [form, setForm] = useState({ subject: "", message: "" });
  const [reply, setReply] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [reservations, setReservations] = useState([]);
  const [myFeedback, setMyFeedback] = useState([]);
  const [ratingForm, setRatingForm] = useState({
    reservation_id: "",
    rating: 5,
    comment: ""
  });
  const [ratingSubmitting, setRatingSubmitting] = useState(false);

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadData = useCallback(async () => {
    const [ticketsData, historyData, feedbackData] = await Promise.all([
      request("/support/tickets/mine"),
      request("/reservations/history"),
      request("/feedback/mine")
    ]);
    setTickets(ticketsData);
    setSelectedId((prev) => prev || ticketsData[0]?._id || "");
    setReservations(historyData);
    setMyFeedback(feedbackData);
  }, []);

  useEffect(() => {
    loadData().catch((err) => setError(err.message));

    const socket = io(API.replace(/\/api$/, ""));
    socket.on("support_ticket_updated", (updated) => {
      setTickets((current) =>
        current.map((t) => (t._id === updated._id ? updated : t))
      );
    });
    return () => socket.close();
  }, [loadData]);

  const selectedTicket = tickets.find((t) => t._id === selectedId) || null;

  const ratedReservationIds = new Set(
    myFeedback
      .filter((f) => f.reservation_id)
      .map((f) => String(f.reservation_id))
  );
  const unratedReservations = reservations.filter(
    (r) => !ratedReservationIds.has(String(r._id))
  );

  const createTicket = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setSubmitting(true);
    try {
      const created = await request("/support/tickets", {
        method: "POST",
        body: JSON.stringify(form)
      });
      setForm({ subject: "", message: "" });
      setTickets((current) => [created, ...current]);
      setSelectedId(created._id);
      setNotice("Support query submitted.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const sendReply = async (event) => {
    event.preventDefault();
    if (!selectedTicket || !reply.trim()) return;
    setError("");
    try {
      const updated = await request(`/support/tickets/${selectedTicket._id}/reply`, {
        method: "POST",
        body: JSON.stringify({ message: reply })
      });
      setTickets((current) =>
        current.map((t) => (t._id === updated._id ? updated : t))
      );
      setReply("");
    } catch (err) {
      setError(err.message);
    }
  };

  const submitFeedback = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setRatingSubmitting(true);
    try {
      const created = await request("/feedback", {
        method: "POST",
        body: JSON.stringify({
          rating: ratingForm.rating,
          comment: ratingForm.comment,
          ...(ratingForm.reservation_id
            ? { reservation_id: ratingForm.reservation_id }
            : {})
        })
      });
      setMyFeedback((current) => [created, ...current]);
      setRatingForm({ reservation_id: "", rating: 5, comment: "" });
      setNotice("Thank you! Your rating and feedback have been submitted.");
    } catch (err) {
      setError(err.message);
    } finally {
      setRatingSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#07111f] px-5 py-7 text-slate-100 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header>
          <Link
            to="/dashboard"
            className="mb-2 inline-flex items-center gap-1.5 text-xs text-cyan-300 hover:text-cyan-200"
          >
            <ArrowLeft size={14} /> Back to live dashboard
          </Link>
          <div className="flex items-center gap-2">
            <LifeBuoy className="text-cyan-300" />
            <h1 className="text-3xl font-bold text-white">
              Support &amp; Feedback Center
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-400">
            Submit support queries, track admin replies, and rate your parking experience.
          </p>
        </header>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-300">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">
            {notice}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
          <div className="space-y-6">
            <form onSubmit={createTicket} className="card space-y-3 p-5">
              <h2 className="text-lg font-semibold text-white">
                Submit a New Query
              </h2>
              <label className="block text-xs text-slate-300">
                Subject
                <input
                  required
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                  placeholder="e.g. Issue with booking SP-..."
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
                />
              </label>
              <label className="block text-xs text-slate-300">
                Message
                <textarea
                  required
                  rows={3}
                  value={form.message}
                  onChange={(e) => setForm({ ...form, message: e.target.value })}
                  placeholder="Describe your question or issue..."
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
                />
              </label>
              <button
                disabled={submitting}
                className="w-full rounded-xl bg-cyan-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-cyan-300 disabled:opacity-50"
              >
                {submitting ? "Sending..." : "Submit Query"}
              </button>
            </form>

            <section className="card p-5">
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-400">
                My Queries ({tickets.length})
              </h2>
              {tickets.length ? (
                <div className="space-y-2">
                  {tickets.map((t) => (
                    <button
                      key={t._id}
                      type="button"
                      onClick={() => setSelectedId(t._id)}
                      className={`w-full rounded-xl border p-3 text-left transition ${
                        selectedId === t._id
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
                      <p className="mt-1 text-[11px] text-slate-400">
                        {new Date(t.lastMessageAt || t.createdAt).toLocaleString()}
                      </p>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  You have not submitted any support queries yet.
                </p>
              )}
            </section>
          </div>

          <section className="card flex min-h-[28rem] flex-col p-5">
            {selectedTicket ? (
              <>
                <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3">
                  <div>
                    <h2 className="text-lg font-semibold text-white">
                      {selectedTicket.subject}
                    </h2>
                    <p className="text-xs text-slate-400">
                      Status: {selectedTicket.status.replace("_", " ")}
                    </p>
                  </div>
                </div>

                <div className="flex-1 space-y-3 overflow-y-auto pr-1">
                  {selectedTicket.messages.map((m) => (
                    <div
                      key={m._id}
                      className={`flex flex-col ${
                        m.senderRole === "user" ? "items-end" : "items-start"
                      }`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${
                          m.senderRole === "user"
                            ? "bg-cyan-400/15 text-cyan-100"
                            : "border border-slate-800 bg-slate-950 text-slate-200"
                        }`}
                      >
                        <p className="mb-1 text-[10px] font-semibold uppercase text-slate-400">
                          {m.senderRole === "admin" ? "Admin" : "You"} ·{" "}
                          {new Date(m.createdAt).toLocaleString()}
                        </p>
                        <p>{m.body}</p>
                      </div>
                    </div>
                  ))}
                </div>

                <form
                  onSubmit={sendReply}
                  className="mt-4 flex gap-2 border-t border-slate-800 pt-3"
                >
                  <input
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    placeholder="Write a follow-up message..."
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                  />
                  <button
                    disabled={!reply.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-cyan-300 disabled:opacity-50"
                  >
                    <Send size={14} /> Send
                  </button>
                </form>
              </>
            ) : (
              <p className="m-auto text-sm text-slate-400">
                Select a query to view the conversation.
              </p>
            )}
          </section>
        </div>

        <section className="grid gap-6 lg:grid-cols-2">
          <form onSubmit={submitFeedback} className="card space-y-4 p-6">
            <div className="flex items-center gap-2">
              <Star className="text-amber-400" size={20} />
              <h2 className="text-lg font-semibold text-white">
                Rate Your Parking Experience
              </h2>
            </div>

            <div>
              <p className="mb-2 text-xs text-slate-300">Rating (1 to 5 stars)</p>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRatingForm({ ...ratingForm, rating: star })}
                    aria-label={`Rate ${star} stars`}
                    className="p-1 transition hover:scale-110"
                  >
                    <Star
                      size={24}
                      className={
                        star <= ratingForm.rating
                          ? "fill-amber-400 text-amber-400"
                          : "text-slate-600"
                      }
                    />
                  </button>
                ))}
                <span className="ml-2 text-sm font-semibold text-amber-300">
                  {ratingForm.rating} / 5
                </span>
              </div>
            </div>

            {unratedReservations.length > 0 && (
              <label className="block text-xs text-slate-300">
                Associated Booking (optional)
                <select
                  value={ratingForm.reservation_id}
                  onChange={(e) =>
                    setRatingForm({ ...ratingForm, reservation_id: e.target.value })
                  }
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
                >
                  <option value="">General Platform Feedback</option>
                  {unratedReservations.map((r) => (
                    <option key={r._id} value={r._id}>
                      #{r.bookingCode || r.slot_id} · {r.slot_id} (
                      {new Date(r.start_time).toLocaleDateString()})
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="block text-xs text-slate-300">
              Feedback Comment (optional)
              <textarea
                rows={3}
                value={ratingForm.comment}
                onChange={(e) =>
                  setRatingForm({ ...ratingForm, comment: e.target.value })
                }
                placeholder="Share your experience with parking, slots, or support..."
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
              />
            </label>

            <button
              disabled={ratingSubmitting}
              className="w-full rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
            >
              {ratingSubmitting ? "Submitting..." : "Submit Rating & Feedback"}
            </button>
          </form>

          <section className="card p-6">
            <h2 className="mb-4 text-lg font-semibold text-white">
              My Submitted Feedback ({myFeedback.length})
            </h2>
            {myFeedback.length ? (
              <div className="max-h-80 space-y-3 overflow-y-auto pr-1">
                {myFeedback.map((fb) => (
                  <div
                    key={fb._id}
                    className="rounded-xl border border-slate-800 bg-slate-950/50 p-3.5 text-sm"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-amber-300">
                        {"★".repeat(fb.rating)}
                        {"☆".repeat(5 - fb.rating)}
                      </span>
                      <span className="text-xs text-slate-500">
                        {new Date(fb.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    {fb.comment && (
                      <p className="mt-2 text-xs text-slate-300">{fb.comment}</p>
                    )}
                    {fb.slot_id && (
                      <p className="mt-1 text-[11px] text-cyan-300">
                        Slot {fb.slot_id}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                You have not submitted any feedback yet.
              </p>
            )}
          </section>
        </section>
      </div>
    </main>
  );
}
