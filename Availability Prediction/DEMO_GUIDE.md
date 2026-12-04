# PARKNOVA Capstone Demonstration Guide

## 1. Startup Commands

1. **Start Python FastAPI ML Service (Port 8000):**
   ```powershell
   cd "Availability Prediction"
   .\.venv\Scripts\uvicorn.exe app:app --host 0.0.0.0 --port 8000
   ```
2. **Start MERN Stack (Express 5000 + React 5173):**
   ```powershell
   npm run dev
   ```
3. **Optional — Independent Streamlit Dashboard (Port 8501):**
   ```powershell
   & "Availability Prediction\.venv\Scripts\streamlit.exe" run "Availability Prediction\demo_dashboard.py"
   ```

## 2. Step-by-Step Teacher Demonstration

1. **Open the Website:** Navigate to `http://localhost:5173` and log in as Admin.
2. **Open AI Predictions & Demand Heatmap (`/analytics`):**
   - Show the **DEMO MODE** badge, live occupancy cards, 30-min & 60-min Random Forest predictions, and the cyan SVG forecast chart.
   - Switch the floor dropdown (`All floors` → `Basement` → `Ground Floor` → `First Floor`) to show floor-specific 36-slot predictions.
   - Show the **Smart Parking Finder**, **AI Parking Recommendation**, and **AI Journey Planner** (`Right now`, `+30 min`, `+60 min`).
   - Switch between **Historical Birmingham Reference** and **Simulated Floor Demand** heatmaps, and expand **AI Model Performance** to show test `R²`, `MAE`, and `RMSE`.
3. **Open Parking Simulation Lab (`/simulation`):**
   - Click **Peak Hours**, **Empty Parking**, or **Reset Sample Data** (Basement 28, Ground 18, First 6).
   - Toggle **Use Simulated Date & Time** (e.g., `11:00` for supported daytime hours vs. `22:00` for `Forecast Unavailable`).
   - Return to `/analytics` to show all predictions, recommendations, and finder cards updated from MongoDB.
