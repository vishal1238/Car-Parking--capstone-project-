# PARKNOVA Reporting Module (`REPORTING_MODULE.md`)

## 1. Dependencies Added
- `jspdf` & `jspdf-autotable` in `client/package.json`

## 2. Implemented Reports (`client/src/utils/reportGenerator.js`)
- **Driver Future Parking Prediction Report (PDF & CSV):** A4 white-background PDF with PARKNOVA navy/cyan header, arrival/departure window, floor, vehicle/EV requirements, ML occupancy estimates, confirmed MongoDB reservable slots, and limitations.
- **Parking Analytics Report (PDF & CSV):** A4 PDF executive summary from `parking_occupancy_history` (respecting floor, data source, and date range filters), plus Floor-Wise CSV and History CSV (`GET /api/history/export`).
- **AI Model Performance Report (PDF & CSV):** A4 PDF & CSV containing actual saved test `MAE`, `RMSE`, and `R²` scores from FastAPI `/model-info`.

## 3. Modified Files
- `client/src/utils/reportGenerator.js` (new)
- `client/src/components/ParkingHistorySection.jsx`
- `client/src/pages/AnalyticsPage.jsx`
