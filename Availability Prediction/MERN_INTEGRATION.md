# MERN Integration Guide — PARKNOVA Availability Prediction

> **Status:** Integration design only. Existing MERN files have **not** been modified.

## 1. Existing MERN Architecture (Read-Only Findings)
- **Express Server Entry:** `server/server.js`
- **Parking REST Routes:** `server/routes/api.js` (plus `adminRoutes.js`, `iotRoutes.js`, etc.)
- **MongoDB Slot Schema:** `server/models/ParkingSlot.js`
  - `floor` (String, e.g. `"Basement"`, `"Ground"`, `"First"`)
  - `slotNumber` (String), `slot_id` (String)
  - `status` / `current_status`: enum `["available", "occupied", "reserved", "ev_charging", "offline", "maintenance"]`
  - `isEV` (Boolean)
- **React AI Predictions & Heatmap Page:** `client/src/pages/AnalyticsPage.jsx`

## 2. How Express Calls FastAPI
Express queries MongoDB (`ParkingSlot`), counts operational capacity (excluding `offline` and `maintenance` slots) and currently occupied slots (`occupied`, `ev_charging`, and optionally `reserved` tracked separately), then calls `POST http://127.0.0.1:8000/predict`:

```javascript
// Example Express handler (for future integration in server/routes/api.js)
const slots = await ParkingSlot.find(floorFilter);
const operationalSlots = slots.filter(s => !["offline", "maintenance"].includes(s.status));
const occupiedSlots = operationalSlots.filter(s => ["occupied", "ev_charging"].includes(s.status));

const response = await fetch("http://127.0.0.1:8000/predict", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    total_slots: operationalSlots.length,
    occupied_slots: occupiedSlots.length,
    timestamp: new Date().toISOString()
  })
});
const prediction = await response.json();
```

## 3. Handling Reservations, EV, Offline & Maintenance Slots
- **Offline & Maintenance:** Exclude from `total_slots` so unavailable hardware/bays are never counted as bookable.
- **Reservations:** Subtract active upcoming reservations from `estimated_unoccupied_slots` in Express before displaying bookable capacity in `AnalyticsPage.jsx`.
- **EV Bays (`isEV: true`):** Report EV-bay availability separately from general slots.
