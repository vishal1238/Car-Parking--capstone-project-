# PARKNOVA End-to-End Testing & Validation Report

**Date:** 2026-12-04  
**Scope:** ML Models, FastAPI Service, Express + MongoDB Integration, and React Frontend (`AnalyticsPage` + `DemandHeatmapSection`)

---

## 1. Automated Test Results

| Suite | Command | Result | Status |
| :--- | :--- | :--- | :--- |
| Python ML & FastAPI (`Availability Prediction/tests/`) | `pytest Availability Prediction/tests -q` | `16 passed in 15.23s` | **PASS** |
| Express Backend (`server/tests/*.test.js`) | `npm --prefix server test` | `9 passed, 0 failed` | **PASS** |
| React Frontend Production Build | `npm --prefix client run build` | `1636 modules transformed, built in 11.56s` | **PASS** |

---

## 2. Functional & Integration Tests Performed

| Area | Test Case | Expected Result | Actual Result | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Short-Term Prediction** | Empty (`0`), Low (`15`), Moderate (`54`), High (`90`), Full (`108`) | Valid `0–108` slots, no negatives | All 5 returned HTTP `200` within `[0, 108]` | **PASS** |
| **Floor-Wise Filtering** | `All Floors` (108), `Basement` (36), `Ground` (36), `First` (36) | Floor-specific MongoDB counts & FastAPI predictions | All 4 returned HTTP `200` with exact floor capacities | **PASS** |
| **Future Availability** | Today, +1d, +2d, +7d (`14:00–16:00`) & unsupported (`22:00`) | Supported hours return forecast; `22:00` marked unavailable | Supported returned `forecast_supported: true`; `22:00` returned `false` | **PASS** |
| **FastAPI Endpoints** | `/health`, `/predict`, `/predict-future`, `/predict-heatmap-week`, `/heatmap`, `/peak-hours`, `/model-info` | HTTP `200` with structured JSON & `null` for missing hours | All endpoints returned HTTP `200` | **PASS** |
| **Model Validation** | Chronological 70/15/15 split, no target leakage | 30m RF test `R²=0.98247`; 60m RF test `R²=0.94226`; Future RF test `R²=0.19597` | Verified in `reports/model_performance.csv` & `future_model_metadata.json` | **PASS** |

---

## 3. Bugs Identified & Fixed During Project
1. **`server/routes/api.js`:** Fixed `ReferenceError: authenticate is not defined` by replacing `authenticate` with `authMiddleware`.
2. **Forecast Chart Ordering:** Replaced alphabetical `st.line_chart` / compressed SVG with full-width ordered charts (`Right Now → After 30 Minutes → After 60 Minutes`).
3. **Heatmap Modes & Summary Stats:** Replaced synthetic weekday/weekend-only formula with **Historical Parking Demand** (Birmingham) and **AI Predicted Parking Demand** (`models/parking_future.pkl`), computing `busiest_hour`, `least_busy_hour`, and `busiest_day` from the active matrix.

---

## 4. Remaining Limitations
- **Dataset Scope:** Models were trained on UCI Parking Birmingham (Oct–Dec 2016, hours `07:00–16:59`); overnight hours (`17:00–06:59`) are unsupported.
- **Floor-Specific Patterns:** Birmingham data has no PARKNOVA floor labels; floor-wise estimates scale general patterns to `36` slots while differentiating floors via live MongoDB reservations and slot eligibility.

---

## 5. Startup Commands
1. **FastAPI (Port 8000):**
   ```powershell
   cd "Availability Prediction"
   .\.venv\Scripts\uvicorn.exe app:app --host 0.0.0.0 --port 8000
   ```
2. **MERN Stack (Express 5000 + React 5173):**
   ```powershell
   npm run dev
   ```
3. **Optional Streamlit Dashboard (Port 8501):**
   ```powershell
   & "Availability Prediction\.venv\Scripts\streamlit.exe" run "Availability Prediction\demo_dashboard.py"
   ```
