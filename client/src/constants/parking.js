export const FLOORS = [
  { id: "Basement", label: "Basement", prefix: "B" },
  { id: "Ground", label: "Ground Floor", prefix: "G" },
  { id: "First", label: "First Floor", prefix: "F" }
];

export const VEHICLE_TYPES = [
  { id: "car", label: "Car" },
  { id: "motorcycle", label: "Motorcycle" },
  { id: "van", label: "Van / SUV" }
];

export const STATUS_STYLES = {
  available: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  occupied: "border-rose-500/50 bg-rose-500/10 text-rose-300",
  reserved: "border-amber-500/50 bg-amber-500/10 text-amber-300",
  ev_charging: "border-sky-500/50 bg-sky-500/10 text-sky-300",
  offline: "border-slate-500/50 bg-slate-500/10 text-slate-400",
  maintenance: "border-slate-500/50 bg-slate-500/10 text-slate-400"
};

export const STATUS_LABELS = {
  available: "Available",
  occupied: "Occupied",
  reserved: "Reserved",
  ev_charging: "EV Charging",
  offline: "Offline",
  maintenance: "Maintenance"
};
