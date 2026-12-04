# AI/ML Documentation — PARKNOVA Availability Prediction

## 1. Dataset & Preprocessing
- **Source:** UCI Parking Birmingham (`dataset/parking.csv`, `35,717` raw records across `30` locations, Oct–Dec 2016, hours `07:00–16:59`).
- **Cleaned Dataset:** `dataset/cleaned_parking.csv` (`35,116` records after removing `216` exact duplicates and `385` invalid numeric records).

## 2. Feature Engineering (`src/features.py`)
- **Short-Term (30m & 60m) Features:** `occupancy_rate`, `hour`, `minute`, `day_of_week`, `is_weekend`, `hour_sin`, `hour_cos`, `dow_sin`, `dow_cos`.
- **Future Window Features (`train_future.py`):** Same time features without `occupancy_rate`.
- **Splitting:** Chronological 70% train / 15% validation / 15% test with strict `target_timestamp` boundary checks.

## 3. Model Evaluation Results (Test Set)
| Model | Horizon | MAE | RMSE | R² |
| :--- | :--- | :---: | :---: | :---: |
| Persistence Baseline | 30 min | 0.03713 | 0.05291 | 0.95664 |
| **Random Forest (`parking_30min.pkl`)** | **30 min** | **0.02218** | **0.03364** | **0.98247** |
| Persistence Baseline | 60 min | 0.07018 | 0.10028 | 0.84140 |
| **Random Forest (`parking_60min.pkl`)** | **60 min** | **0.03931** | **0.06051** | **0.94226** |
| **Random Forest (`parking_future.pkl`)** | **Future** | **0.19895** | **0.23623** | **0.19597** |

## 4. FastAPI & MongoDB Integration
- FastAPI (`app.py`) serves `/health`, `/predict`, `/predict-future`, `/predict-heatmap-week`, `/heatmap`, `/peak-hours`, and `/model-info`.
- Express (`server/controllers/analyticsController.js`) queries live MongoDB `ParkingSlot` & `Reservation` records and forwards operational counts to FastAPI.
- `server/services/occupancyHistoryService.js` records 15-minute snapshots into MongoDB `parking_occupancy_history`.
