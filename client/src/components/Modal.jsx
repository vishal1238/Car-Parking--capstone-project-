import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { request } from "../api";
import { VEHICLE_TYPES } from "../constants/parking";

function toLocalInputValue(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toSafeIsoString(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function getMinutesRemaining(endTime) {
  return Math.max(0, Math.ceil((new Date(endTime).getTime() - Date.now()) / 60000));
}

function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function Modal({
  slot,
  reservation,
  user,
  defaultWindow,
  onClose,
  onCreated
}) {
  const initialStart = defaultWindow?.start_time
    ? new Date(defaultWindow.start_time)
    : new Date();
  const initialEnd = defaultWindow?.end_time
    ? new Date(defaultWindow.end_time)
    : new Date(initialStart.getTime() + 60 * 60_000);

  const [form, setForm] = useState({
    user_name: user?.name || "",
    vehicle_number: user?.vehicleNumber || "",
    vehicle_type: slot.vehicleType || "car",
    needs_ev: Boolean(slot.isEV),
    payment_status: "razorpay",
    start_time: toLocalInputValue(initialStart),
    end_time: toLocalInputValue(initialEnd)
  });
  const [quote, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [minutesRemaining, setMinutesRemaining] = useState(() =>
    reservation ? getMinutesRemaining(reservation.end_time) : 0
  );

  const status = slot.status || slot.current_status;
  const isBookable =
    slot.availableForWindow !== undefined
      ? slot.availableForWindow
      : status === "available" || (status === "ev_charging" && slot.isEV);

  useEffect(() => {
    if (!reservation) return undefined;
    const updateRemaining = () =>
      setMinutesRemaining(getMinutesRemaining(reservation.end_time));
    updateRemaining();
    const timer = setInterval(updateRemaining, 30000);
    return () => clearInterval(timer);
  }, [reservation]);

  useEffect(() => {
    if (!isBookable) return undefined;

    const startIso = toSafeIsoString(form.start_time);
    const endIso = toSafeIsoString(form.end_time);
    if (!startIso || !endIso) {
      setQuote(null);
      setQuoteError("Please enter valid entry and exit dates");
      return undefined;
    }

    let cancelled = false;
    setQuoteError("");
    request("/reservations/quote", {
      method: "POST",
      body: JSON.stringify({
        start_time: startIso,
        end_time: endIso,
        vehicleType: form.vehicle_type,
        needsEV: form.needs_ev
      })
    })
      .then((data) => {
        if (!cancelled) setQuote(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setQuote(null);
          setQuoteError(err.message);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isBookable, form.start_time, form.end_time, form.vehicle_type, form.needs_ev]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    const startIso = toSafeIsoString(form.start_time);
    const endIso = toSafeIsoString(form.end_time);
    if (!startIso || !endIso) {
      setError("Please enter valid entry and exit dates");
      return;
    }

    setSaving(true);

    const bookingPayload = {
      slot_id: slot.slot_id,
      user_name: form.user_name,
      vehicle_number: form.vehicle_number,
      vehicle_type: form.vehicle_type,
      needs_ev: form.needs_ev,
      start_time: startIso,
      end_time: endIso
    };

    try {
      if (form.payment_status === "razorpay") {
        const scriptOk = await loadRazorpayScript();
        if (!scriptOk) {
          throw new Error("Could not load Razorpay Checkout script");
        }

        const orderData = await request("/payments/create-order", {
          method: "POST",
          body: JSON.stringify(bookingPayload)
        });

        await new Promise((resolve, reject) => {
          const rzp = new window.Razorpay({
            key: orderData.keyId,
            amount: orderData.amount,
            currency: orderData.currency,
            name: "SmartPark AI",
            description: `Parking Slot ${slot.slot_id}`,
            order_id: orderData.orderId,
            prefill: {
              name: form.user_name,
              email: user?.email || ""
            },
            theme: { color: "#22d3ee" },
            handler: async (response) => {
              try {
                const created = await request("/payments/verify-and-book", {
                  method: "POST",
                  body: JSON.stringify({
                    ...bookingPayload,
                    razorpay_order_id: response.razorpay_order_id,
                    razorpay_payment_id: response.razorpay_payment_id,
                    razorpay_signature: response.razorpay_signature
                  })
                });
                await onCreated({ _verifiedReservation: created });
                resolve();
              } catch (err) {
                reject(err);
              }
            },
            modal: {
              ondismiss: () => reject(new Error("Payment was cancelled"))
            }
          });
          rzp.open();
        });

        onClose();
        return;
      }

      const result = await onCreated({
        ...bookingPayload,
        payment_status: "pending"
      });
      if (result) onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const statusMessage =
    status === "occupied"
      ? "This slot is currently occupied."
      : status === "offline" || status === "maintenance"
        ? `This slot is currently ${status} and cannot be booked.`
        : status === "ev_charging"
          ? "This slot is currently reserved for EV charging."
          : "This slot is not available for the selected time window.";

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center overflow-y-auto bg-black/70 p-4">
      <div className="card my-8 w-full max-w-md p-6">
        <div className="mb-5 flex items-start justify-between">
          <div>
            <p className="eyebrow">
              {isBookable ? "Available for booking" : "Slot status"} · {slot.floor}
            </p>
            <h2 className="mt-1 text-2xl font-bold text-white">
              {slot.slot_id}
              <span className="ml-2 text-sm font-normal text-slate-400">
                ({slot.vehicleType || "car"}, {slot.distance_from_entrance}m)
              </span>
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="text-slate-400 hover:text-white"
          >
            <X />
          </button>
        </div>

        {isBookable ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs text-slate-300">
                Entry time
                <input
                  required
                  type="datetime-local"
                  value={form.start_time}
                  onChange={(e) => setForm({ ...form, start_time: e.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
                />
              </label>

              <label className="block text-xs text-slate-300">
                Exit time
                <input
                  required
                  type="datetime-local"
                  value={form.end_time}
                  onChange={(e) => setForm({ ...form, end_time: e.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
                />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs text-slate-300">
                Driver name
                <input
                  required
                  type="text"
                  value={form.user_name}
                  onChange={(e) => setForm({ ...form, user_name: e.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
                />
              </label>

              <label className="block text-xs text-slate-300">
                Vehicle number
                <input
                  required
                  type="text"
                  value={form.vehicle_number}
                  onChange={(e) => setForm({ ...form, vehicle_number: e.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
                />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs text-slate-300">
                Vehicle category
                <select
                  value={form.vehicle_type}
                  onChange={(e) => setForm({ ...form, vehicle_type: e.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
                >
                  {VEHICLE_TYPES.map((type) => (
                    <option key={type.id} value={type.id}>
                      {type.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs text-slate-300">
                Payment method
                <select
                  value={form.payment_status}
                  onChange={(e) => setForm({ ...form, payment_status: e.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
                >
                  <option value="razorpay">Pay with Razorpay</option>
                  <option value="pending">Hold Unpaid (Auto-expires)</option>
                </select>
              </label>
            </div>

            {slot.isEV && (
              <label className="flex items-center gap-2 text-sm text-sky-300">
                <input
                  type="checkbox"
                  checked={form.needs_ev}
                  onChange={(e) => setForm({ ...form, needs_ev: e.target.checked })}
                  className="accent-cyan-400"
                />
                Include EV charging session
              </label>
            )}

            {quote && (
              <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 text-xs">
                <p className="mb-2 font-semibold uppercase tracking-wider text-slate-400">
                  Price breakdown
                </p>
                <div className="space-y-1 text-slate-300">
                  {quote.breakdown.map((item) => (
                    <div key={item.label} className="flex justify-between">
                      <span>{item.label}</span>
                      <span>
                        {quote.currency} {item.amount}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-2.5 flex justify-between border-t border-slate-800 pt-2 text-sm font-bold text-cyan-300">
                  <span>Total</span>
                  <span>
                    {quote.currency} {quote.totalAmount}
                  </span>
                </div>
              </div>
            )}

            {quoteError && <p className="text-xs text-rose-400">{quoteError}</p>}
            {error && <p className="text-sm text-rose-400">{error}</p>}

            <button
              disabled={saving || Boolean(quoteError)}
              className="w-full rounded-xl bg-cyan-400 px-4 py-3 font-bold text-slate-950 hover:bg-cyan-300 disabled:cursor-wait disabled:opacity-60"
            >
              {saving
                ? "Processing..."
                : form.payment_status === "razorpay"
                  ? "Proceed to Razorpay Payment"
                  : "Hold Unpaid Reservation"}
            </button>
          </form>
        ) : (
          <>
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-4 text-sm text-amber-200">
              <p className="font-semibold">
                {reservation ? "This slot is already reserved." : statusMessage}
              </p>
              {reservation && (
                <p className="mt-2">
                  {minutesRemaining > 0
                    ? `It will be available in approximately ${minutesRemaining} minute${minutesRemaining === 1 ? "" : "s"}.`
                    : "It will be available shortly."}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="mt-6 w-full rounded-xl border border-slate-700 px-4 py-3 font-semibold text-slate-200 hover:border-slate-500"
            >
              Close
            </button>
          </>
        )}
      </div>
    </div>
  );
}
