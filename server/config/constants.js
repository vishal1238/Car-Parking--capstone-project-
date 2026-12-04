export const FLOORS = ["Basement", "Ground", "First"];

export const FLOOR_CONFIG = [
  { name: "Basement", prefix: "B", label: "Basement" },
  { name: "Ground", prefix: "G", label: "Ground Floor" },
  { name: "First", prefix: "F", label: "First Floor" }
];

export const SLOTS_PER_FLOOR = 36;
export const SLOT_ID_PATTERN = /^[A-Z0-9]{1,4}-[0-9]{2,3}$/i;
