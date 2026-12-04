# PARKNOVA Automatic Occupancy History & Analytics

## 1. MongoDB Collection (`parking_occupancy_history`)
- **Model:** `server/models/ParkingOccupancyHistory.js`
- **Fields:** `timestamp`, `floor` (`Basement`, `Ground`, `First`), `totalSlots`, `operationalSlots`, `occupiedSlots`, `unoccupiedSlots`, `availableBookableSlots`, `reservedSlots`, `maintenanceSlots`, `offlineSlots`, `occupancyPercentage`, `dayOfWeek` (`0–6`), `hourOfDay` (`0–23`), `dataSource` (`simulated` | `real`).
- **Unique Index:** `{ floor: 1, dataSource: 1, timestamp: 1 }` prevents duplicate snapshots per 15-minute interval.

## 2. Automatic 15-Minute Scheduler & Sample Seed
- **Scheduler:** `server/services/occupancyHistoryService.js` (`startOccupancyHistoryScheduler()`, started in `server/server.js` after MongoDB connects). Records actual `ParkingSlot` counts every 15 minutes without generating random values.
- **30-Day Sample Seed:** `server/scripts/seedOccupancyHistory.js` (`node server/scripts/seedOccupancyHistory.js`) seeds 30 days of `simulated` 15-minute records (`8,643` records) without overwriting `real` records or existing slots/reservations.

## 3. REST API Endpoints (`server/controllers/historyController.js`)
- `GET /api/history/summary` — total records, avg occupancy, busiest floor, busiest/least busy hour, floor comparison, daily/weekly/monthly trends.
- `GET /api/history/records` — filtered historical records.
- `GET /api/history/export` — CSV export.
