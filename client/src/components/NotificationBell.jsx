import { Bell, CheckCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { request } from "../api";
import { useAuth } from "../auth/AuthContext";

export default function NotificationBell({ socket }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);

  const loadNotifications = () => {
    request("/notifications")
      .then((data) => setItems(data))
      .catch(() => {});
  };

  useEffect(() => {
    loadNotifications();
  }, []);

  useEffect(() => {
    if (!socket || !user) return undefined;
    const handleNew = (notif) => {
      const isForCurrentUser =
        notif.user_id && String(notif.user_id) === String(user.id);
      const isForAdmin = user.role === "admin" && notif.targetRole === "admin";
      if (!isForCurrentUser && !isForAdmin) return;

      setItems((current) => [notif, ...current].slice(0, 40));
    };
    socket.on("notification", handleNew);
    return () => socket.off("notification", handleNew);
  }, [socket, user]);

  const unreadCount = items.filter((n) => !n.read).length;

  const markRead = async (id) => {
    try {
      await request(`/notifications/${id}/read`, { method: "PATCH" });
      setItems((current) =>
        current.map((n) => (n._id === id ? { ...n, read: true } : n))
      );
    } catch {
      // ignore
    }
  };

  const markAllRead = async () => {
    try {
      await request("/notifications/read-all", { method: "POST" });
      setItems((current) => current.map((n) => ({ ...n, read: true })));
    } catch {
      // ignore
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Notifications"
        className="relative rounded-full border border-slate-700 p-2 text-slate-300 hover:border-cyan-400 hover:text-white"
      >
        <Bell size={16} />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="card absolute right-0 z-40 mt-2 w-80 p-4 shadow-2xl">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Notifications
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:text-cyan-200"
              >
                <CheckCheck size={13} /> Mark all read
              </button>
            )}
          </div>

          {items.length ? (
            <div className="max-h-72 space-y-2 overflow-y-auto">
              {items.map((n) => (
                <button
                  key={n._id}
                  type="button"
                  onClick={() => markRead(n._id)}
                  className={`w-full rounded-xl border p-2.5 text-left text-xs transition ${
                    n.read
                      ? "border-slate-800 bg-slate-950/40 text-slate-400"
                      : "border-cyan-500/30 bg-cyan-500/5 text-slate-200"
                  }`}
                >
                  <p className="font-semibold text-white">{n.title}</p>
                  <p className="mt-1 leading-relaxed">{n.message}</p>
                  <p className="mt-1 text-[10px] text-slate-500">
                    {new Date(n.createdAt).toLocaleString()}
                  </p>
                </button>
              ))}
            </div>
          ) : (
            <p className="py-4 text-center text-xs text-slate-500">
              No notifications yet.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
