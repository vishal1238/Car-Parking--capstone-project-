# PARKNOVA — Smart Parking, Reservation & AI Availability Prediction

PARKNOVA is an end-to-end Smart Parking Management System built with **React.js, Node.js, Express.js, MongoDB, Python FastAPI, and Random Forest Regression**, featuring advance reservations, 30/60-minute occupancy forecasting, multi-day future availability checking, interactive 7×24 demand heatmaps, 15-minute occupancy history analytics, and downloadable PDF/CSV reports.

## System Architecture

```mermaid
flowchart LR
  User["Driver / Admin Browser (React :5173)"] -->|"REST API (/api/*)"| Express["Express.js Backend (:5000)"]
  Express -->|"Mongoose"| MongoDB[("MongoDB (smartpark)")]
  Express -->|"HTTP /predict, /predict-future, /heatmap"| FastAPI["Python FastAPI (:8000)"]
  FastAPI -->|"Joblib"| Models["Random Forest Models (.pkl)"]
```

## Prerequisites
- **Node.js** 18+
- **Python** 3.12
- **MongoDB** 6+ (local or hosted)

## Quick Setup & Startup (Windows)
1. Run `setup.bat` to install Node.js & Python dependencies and create `Availability Prediction\.venv` and `server\.env`.
2. Configure `server\.env` (update `MONGODB_URI`, `JWT_SECRET`, `ML_API_URL=http://127.0.0.1:8000`).
3. Run `start.bat` to launch FastAPI (`:8000`), Express (`:5000`), and React (`:5173`).
4. Run `stop.bat` to stop all services.

## Optional Standalone Streamlit Dashboard
```powershell
& "Availability Prediction\.venv\Scripts\streamlit.exe" run "Availability Prediction\demo_dashboard.py"
```

## Testing
- **Express Backend:** `npm --prefix server test` (9 passed)
- **Python ML & FastAPI:** `pytest Availability Prediction/tests -q` (16 passed)
- **React Frontend Build:** `npm --prefix client run build`

## Current Limitations
- ML models were trained on the UCI Parking Birmingham dataset (Oct–Dec 2016, hours `07:00–16:59`); overnight hours (`17:00–06:59`) are unsupported.
- Floor-wise estimates scale general occupancy patterns to `36` slots per floor (`108` total) while differentiating floors via live MongoDB reservations.

## GitHub Teammate Setup Guide
1. **Clone the repository:**
   ```powershell
   git clone <your-repo-url>
   cd Car-Parking--capstone-project--main
   ```
2. **Run setup:**
   ```powershell
   setup.bat
   ```
   This installs Node.js & Python dependencies, creates `Availability Prediction\.venv`, and copies `server\.env.example` to `server\.env`.
3. **Configure MongoDB & Secrets:**
   Edit `server\.env` with your own `MONGODB_URI` (e.g., `mongodb://localhost:27017/smartpark`), `JWT_SECRET`, and `ML_API_URL=http://127.0.0.1:8000`.
   *(The 108 parking slots across Basement, Ground, and First floors are seeded idempotently on server startup.)*
4. **Optional — Seed 30 Days of Simulated Occupancy History:**
   ```powershell
   node server\scripts\seedOccupancyHistory.js
   ```
5. **Start All Services:**
   ```powershell
   start.bat
   ```
   - React: `http://localhost:5173`
   - Express: `http://localhost:5000`
   - FastAPI: `http://127.0.0.1:8000/docs`
