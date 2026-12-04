import { Edit3, Star, XCircle } from "lucide-react";
import { useEffect, useState } from "react";

function minutesUntil(date) {
  return Math.max(0, Math.ceil((new Date(date).getTime() - Date.now()) / 60000));
}

function toLocalInput(date) {
  const d = new Date(date);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function ReservationRow({
  reservation,
  existingFeedback,
  onCancel,
  onModify,
  onSubmitFeedback,
  cancelling
}) {
  const [minutes, setMinutes] = useState(() => minutesUntil(reservation.end_time));
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({
    start_time: toLocalInput(reservation.start_time),
    end_time: toLocalInput(reservation.end_time),
    vehicle_number: reservation.vehicle_number
  });
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState("");

  const [ratingOpen, setRatingOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [ratingSaving, setRatingSaving] = useState(false);
  const [ratingError, setRatingError] = useState("");

  useEffect(() => {
    setMinutes(minutesUntil(reservation.end_time));
    const timer = setInterval(() => setMinutes(minutesUntil(reservation.end_time)), 30000);
    return () => clearInterval(timer);
  }, [reservation.end_time]);

  const active = reservation.status === "active" && minutes > 0;
  const badgeClass = active
    ? "bg-amber-400/10 text-amber-300"
    : reservation.status === "cancelled" || reservation.status === "no_show"
      ? "bg-rose-400/10 text-rose-300"
      : "bg-slate-700 text-slate-300";

  const handleSave = async (event) => {
    event.preventDefault();
    setEditError("");
    const startDate = new Date(editForm.start_time);
    const endDate = new Date(editForm.end_time);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      setEditError("Please enter valid start and end times");
      return;
    }
    setSaving(true);
    try {
      await onModify(reservation._id, {
        start_time: startDate.toISOString(),
        end_time: endDate.toISOString(),
        vehicle_number: editForm.vehicle_number
      });
      setEditing(false);
    } catch (err) {
      setEditError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleFeedbackSubmit = async (event) => {
    event.preventDefault();
    if (!onSubmitFeedback) return;
    setRatingError("");
    setRatingSaving(true);
    try {
      await onSubmitFeedback({
        reservation_id: reservation._id,
        rating,
        comment
      });
      setRatingOpen(false);
    } catch (err) {
      setRatingError(err.message);
    } finally {
      setRatingSaving(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-white">
            {reservation.slot_id} · {reservation.vehicle_number}
            {reservation.bookingCode && (
              <span className="ml-2 text-xs font-normal text-cyan-300">
                #{reservation.bookingCode}
              </span>
            )}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {new Date(reservation.start_time).toLocaleString()} →{" "}
            {new Date(reservation.end_time).toLocaleTimeString()}
          </p>
          {reservation.pricing && (
            <p className="mt-1 text-xs text-emerald-300">
              {reservation.pricing.currency} {reservation.pricing.totalAmount} ·{" "}
              <span className="capitalize text-slate-400">
                {reservation.paymentStatus}
              </span>
            </p>
          )}
        </div>

        <span className={`rounded-full px-2.5 py-1 text-xs ${badgeClass}`}>
          {active ? `${minutes} min left` : reservation.status.replace("_", " ")}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-4">
        {active && !editing && (
          <>
            {onModify && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300 hover:text-cyan-200"
              >
                <Edit3 size={13} />
                Modify
              </button>
            )}
            <button
              disabled={cancelling}
              onClick={() => onCancel(reservation._id)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-300 hover:text-rose-200 disabled:opacity-50"
            >
              <XCircle size={14} />
              {cancelling ? "Cancelling..." : "Cancel reservation"}
            </button>
          </>
        )}

        {existingFeedback ? (
          <span className="inline-flex items-center gap-1 text-xs text-amber-300">
            <Star size={13} className="fill-amber-300" />
            Rated {existingFeedback.rating}/5
          </span>
        ) : (
          onSubmitFeedback &&
          !ratingOpen && (
            <button
              type="button"
              onClick={() => setRatingOpen(true)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300 hover:text-amber-200"
            >
              <Star size={13} />
              Rate experience
            </button>
          )
        )}
      </div>

      {editing && (
        <form onSubmit={handleSave} className="mt-3 space-y-2 border-t border-slate-800 pt-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              type="datetime-local"
              required
              value={editForm.start_time}
              onChange={(e) => setEditForm({ ...editForm, start_time: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
            />
            <input
              type="datetime-local"
              required
              value={editForm.end_time}
              onChange={(e) => setEditForm({ ...editForm, end_time: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
            />
          </div>
          <input
            type="text"
            required
            value={editForm.vehicle_number}
            onChange={(e) => setEditForm({ ...editForm, vehicle_number: e.target.value })}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
            placeholder="Vehicle number"
          />
          {editError && <p className="text-xs text-rose-400">{editError}</p>}
          <div className="flex gap-2">
            <button
              disabled={saving}
              className="rounded-lg bg-cyan-400 px-3 py-1.5 text-xs font-bold text-slate-950"
            >
              {saving ? "Saving..." : "Save changes"}
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {ratingOpen && (
        <form
          onSubmit={handleFeedbackSubmit}
          className="mt-3 space-y-2.5 border-t border-slate-800 pt-3"
        >
          <div className="flex items-center gap-1.5">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                onClick={() => setRating(star)}
                aria-label={`Rate ${star} stars`}
                className="p-0.5"
              >
                <Star
                  size={18}
                  className={
                    star <= rating
                      ? "fill-amber-400 text-amber-400"
                      : "text-slate-600"
                  }
                />
              </button>
            ))}
            <span className="ml-2 text-xs text-slate-400">{rating}/5</span>
          </div>
          <textarea
            rows={2}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Optional feedback about your parking experience..."
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
          />
          {ratingError && <p className="text-xs text-rose-400">{ratingError}</p>}
          <div className="flex gap-2">
            <button
              disabled={ratingSaving}
              className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950"
            >
              {ratingSaving ? "Submitting..." : "Submit Feedback"}
            </button>
            <button
              type="button"
              onClick={() => setRatingOpen(false)}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300"
            >
              Close
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
