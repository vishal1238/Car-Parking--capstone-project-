import json
from pathlib import Path
import joblib
import numpy as np
import pandas as pd

try:
    from .features import FEATURE_COLUMNS
except ImportError:
    from features import FEATURE_COLUMNS

BASE_DIR = Path(__file__).resolve().parent.parent
MODEL_30_PATH = BASE_DIR / "models" / "parking_30min.pkl"
MODEL_60_PATH = BASE_DIR / "models" / "parking_60min.pkl"
MODEL_FUTURE_PATH = BASE_DIR / "models" / "parking_future.pkl"
METADATA_PATH = BASE_DIR / "reports" / "model_metadata.json"

SUPPORTED_HOURS = set(range(7, 17))
FUTURE_FEATURES = ["hour", "minute", "day_of_week", "is_weekend", "hour_sin", "hour_cos", "dow_sin", "dow_cos"]


def load_models():
    """Load both saved Joblib models and metadata using portable relative paths."""
    model_30 = joblib.load(MODEL_30_PATH)
    model_60 = joblib.load(MODEL_60_PATH)
    metadata = {}
    if METADATA_PATH.exists():
        with open(METADATA_PATH, "r", encoding="utf-8") as f:
            metadata = json.load(f)
    return model_30, model_60, metadata


def _build_feature_row(occupancy_rate: float, ts: pd.Timestamp) -> pd.DataFrame:
    hour = ts.hour
    minute = ts.minute
    dow = ts.dayofweek
    is_weekend = 1 if dow in (5, 6) else 0
    row = {
        "occupancy_rate": float(occupancy_rate),
        "hour": hour,
        "minute": minute,
        "day_of_week": dow,
        "is_weekend": is_weekend,
        "hour_sin": float(np.sin(2 * np.pi * hour / 24.0)),
        "hour_cos": float(np.cos(2 * np.pi * hour / 24.0)),
        "dow_sin": float(np.sin(2 * np.pi * dow / 7.0)),
        "dow_cos": float(np.cos(2 * np.pi * dow / 7.0)),
    }
    return pd.DataFrame([row], columns=FEATURE_COLUMNS)


def predict_availability(total_capacity: int, current_occupied: int, timestamp) -> dict:
    """Validate inputs, predict 30m and 60m occupancy, and convert to slot estimates."""
    if not isinstance(total_capacity, (int, np.integer)) or isinstance(total_capacity, bool) or total_capacity <= 0:
        raise ValueError("total_capacity must be a positive integer.")
    if not isinstance(current_occupied, (int, np.integer)) or isinstance(current_occupied, bool) or current_occupied < 0 or current_occupied > total_capacity:
        raise ValueError(f"current_occupied must be an integer between 0 and {total_capacity}.")

    try:
        ts = pd.to_datetime(timestamp)
        if pd.isna(ts):
            raise ValueError("Invalid timestamp.")
    except Exception as exc:
        raise ValueError(f"Invalid timestamp: {timestamp}") from exc

    current_rate = current_occupied / float(total_capacity)
    X = _build_feature_row(current_rate, ts)

    model_30, model_60, metadata = load_models()
    rate_30 = float(np.clip(model_30.predict(X)[0], 0.0, 1.0))
    rate_60 = float(np.clip(model_60.predict(X)[0], 0.0, 1.0))

    occ_30 = int(round(rate_30 * total_capacity))
    occ_60 = int(round(rate_60 * total_capacity))
    unocc_30 = int(total_capacity - occ_30)
    unocc_60 = int(total_capacity - occ_60)

    ts_30 = ts + pd.Timedelta(minutes=30)
    ts_60 = ts + pd.Timedelta(minutes=60)

    warnings = []
    if ts.hour not in SUPPORTED_HOURS:
        warnings.append(
            f"Current hour ({ts.hour:02d}:00) is outside the supported training observation hours (07:00–16:59)."
        )
    if ts_30.hour not in SUPPORTED_HOURS or ts_60.hour not in SUPPORTED_HOURS:
        warnings.append(
            "One or more forecast timestamps fall outside the supported observation hours (07:00–16:59)."
        )
    if total_capacity < 220:
        warnings.append(
            f"Capacity ({total_capacity} slots) is smaller than the Birmingham training locations (220–4675 slots); "
            "results are capacity-adjusted demonstration estimates."
        )

    return {
        "input": {
            "total_capacity": int(total_capacity),
            "current_occupied": int(current_occupied),
            "current_unoccupied": int(total_capacity - current_occupied),
            "current_occupancy_pct": round(current_rate * 100.0, 2),
            "timestamp": ts.isoformat(),
        },
        "forecasts": {
            "30min": {
                "forecast_timestamp": ts_30.isoformat(),
                "predicted_occupancy_rate": round(rate_30, 4),
                "predicted_occupancy_pct": round(rate_30 * 100.0, 2),
                "estimated_occupied_slots": occ_30,
                "estimated_unoccupied_slots": unocc_30,
            },
            "60min": {
                "forecast_timestamp": ts_60.isoformat(),
                "predicted_occupancy_rate": round(rate_60, 4),
                "predicted_occupancy_pct": round(rate_60 * 100.0, 2),
                "estimated_occupied_slots": occ_60,
                "estimated_unoccupied_slots": unocc_60,
            },
        },
        "warnings": warnings,
        "unsupported_hours": len([w for w in warnings if "supported" in w.lower()]) > 0,
        "model_info": metadata.get("models", {}),
        "limitations": (
            "Models were trained on UCI Parking Birmingham data (hours 07:00–16:59), not local PARKNOVA data. "
            "Estimated unoccupied slots are not guaranteed bookable slots because reservations and maintenance restrictions may apply."
        ),
    }


def _demand_level(pct: float) -> str:
    if pct < 30:
        return "Low"
    if pct < 60:
        return "Moderate"
    if pct < 85:
        return "High"
    return "Very High"


def predict_future_window(total_capacity: int, arrival_timestamp: str, departure_timestamp: str) -> dict:
    """Predict future occupancy across a user-selected arrival/departure window without current occupancy."""
    if not isinstance(total_capacity, (int, np.integer)) or isinstance(total_capacity, bool) or total_capacity <= 0:
        raise ValueError("total_capacity must be a positive integer.")

    arr = pd.to_datetime(arrival_timestamp)
    dep = pd.to_datetime(departure_timestamp)
    if pd.isna(arr) or pd.isna(dep):
        raise ValueError("Invalid arrival or departure timestamp.")
    if dep <= arr:
        raise ValueError("Departure timestamp must be after arrival timestamp.")

    model_future = joblib.load(MODEL_FUTURE_PATH)

    # Generate 30-minute intervals across the window (capped at 48 steps)
    steps = []
    cur = arr
    while cur <= dep and len(steps) < 48:
        supported = cur.hour in SUPPORTED_HOURS
        if supported:
            dow = cur.day_of_week
            row = pd.DataFrame([{
                "hour": cur.hour,
                "minute": cur.minute,
                "day_of_week": dow,
                "is_weekend": 1 if dow in (5, 6) else 0,
                "hour_sin": float(np.sin(2 * np.pi * cur.hour / 24.0)),
                "hour_cos": float(np.cos(2 * np.pi * cur.hour / 24.0)),
                "dow_sin": float(np.sin(2 * np.pi * dow / 7.0)),
                "dow_cos": float(np.cos(2 * np.pi * dow / 7.0)),
            }], columns=FUTURE_FEATURES)
            rate = float(np.clip(model_future.predict(row)[0], 0.0, 1.0))
            occ = int(round(rate * total_capacity))
            steps.append({
                "timestamp": cur.isoformat(),
                "supported": True,
                "predicted_occupancy_pct": round(rate * 100.0, 2),
                "estimated_occupied_slots": occ,
                "estimated_unoccupied_slots": int(total_capacity - occ),
            })
        else:
            steps.append({
                "timestamp": cur.isoformat(),
                "supported": False,
                "predicted_occupancy_pct": None,
                "estimated_occupied_slots": None,
                "estimated_unoccupied_slots": None,
            })
        cur = cur + pd.Timedelta(minutes=30)

    supported_steps = [s for s in steps if s["supported"]]
    if not supported_steps:
        return {
            "forecast_supported": False,
            "arrival_timestamp": arr.isoformat(),
            "departure_timestamp": dep.isoformat(),
            "total_capacity": int(total_capacity),
            "predicted_occupancy_pct": None,
            "estimated_occupied_slots": None,
            "estimated_unoccupied_slots": None,
            "expected_demand_level": "Unavailable",
            "timeline": steps,
            "limitations": "Selected period falls outside supported historical observation hours (07:00–16:59).",
        }

    avg_pct = round(sum(s["predicted_occupancy_pct"] for s in supported_steps) / len(supported_steps), 2)
    avg_occ = int(round((avg_pct / 100.0) * total_capacity))
    return {
        "forecast_supported": True,
        "arrival_timestamp": arr.isoformat(),
        "departure_timestamp": dep.isoformat(),
        "total_capacity": int(total_capacity),
        "predicted_occupancy_pct": avg_pct,
        "estimated_occupied_slots": avg_occ,
        "estimated_unoccupied_slots": int(total_capacity - avg_occ),
        "expected_demand_level": _demand_level(avg_pct),
        "timeline": steps,
        "limitations": (
            "Historical-pattern estimate trained on UCI Parking Birmingham (Oct–Dec 2016, hours 07:00–16:59). "
            "Does not reflect annual seasonality, holidays, or local PARKNOVA floor-specific patterns."
        ),
    }


def predict_week_heatmap(arrival_date: str, total_capacity: int = 108) -> dict:
    """Generate a 7x24 AI-predicted demand heatmap for the week containing arrival_date."""
    dt = pd.to_datetime(arrival_date)
    if pd.isna(dt):
        raise ValueError("Invalid arrival_date.")
    # Find Sunday of that week (weekday(): Mon=0..Sun=6 -> days_since_sun = (dt.weekday() + 1) % 7)
    days_since_sun = (dt.weekday() + 1) % 7
    sunday = (dt - pd.Timedelta(days=days_since_sun)).normalize()

    model_future = joblib.load(MODEL_FUTURE_PATH)
    days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
    hours = list(range(24))
    matrix = {}
    dates_map = {}

    for i, day_name in enumerate(days):
        cur_date = sunday + pd.Timedelta(days=i)
        dates_map[day_name] = cur_date.strftime("%Y-%m-%d")
        dow = cur_date.dayofweek
        is_wk = 1 if dow in (5, 6) else 0
        row_vals = []
        for h in hours:
            if h not in SUPPORTED_HOURS:
                row_vals.append(None)
            else:
                X = pd.DataFrame([{
                    "hour": h,
                    "minute": 0,
                    "day_of_week": dow,
                    "is_weekend": is_wk,
                    "hour_sin": float(np.sin(2 * np.pi * h / 24.0)),
                    "hour_cos": float(np.cos(2 * np.pi * h / 24.0)),
                    "dow_sin": float(np.sin(2 * np.pi * dow / 7.0)),
                    "dow_cos": float(np.cos(2 * np.pi * dow / 7.0)),
                }], columns=FUTURE_FEATURES)
                rate = float(np.clip(model_future.predict(X)[0], 0.0, 1.0))
                row_vals.append(round(rate * 100.0, 2))
        matrix[day_name] = row_vals

    # Compute summary stats from this predicted matrix
    hour_avgs = {}
    for h in SUPPORTED_HOURS:
        vals = [matrix[d][h] for d in days if matrix[d][h] is not None]
        if vals:
            hour_avgs[h] = round(sum(vals) / len(vals), 2)
    day_avgs = {}
    for d in days:
        vals = [v for v in matrix[d] if v is not None]
        if vals:
            day_avgs[d] = round(sum(vals) / len(vals), 2)

    busiest_h = max(hour_avgs, key=hour_avgs.get)
    least_h = min(hour_avgs, key=hour_avgs.get)
    busiest_d = max(day_avgs, key=day_avgs.get)

    return {
        "metadata": {
            "dataset_source": "AI Predicted Demand (Random Forest future model trained on UCI Parking Birmingham)",
            "week_start": dates_map["Sunday"],
            "week_end": dates_map["Saturday"],
            "total_capacity": int(total_capacity),
            "demonstration_status": "Model-estimated demand (hours 07:00-16:59 supported)",
        },
        "days": days,
        "dates": dates_map,
        "hours": hours,
        "occupancy_pct_matrix": matrix,
        "summary": {
            "busiest_hour": {"hour": busiest_h, "avg_occupancy_pct": hour_avgs[busiest_h]},
            "least_busy_hour": {"hour": least_h, "avg_occupancy_pct": hour_avgs[least_h]},
            "busiest_day": {"day": busiest_d, "avg_occupancy_pct": day_avgs[busiest_d]},
        },
    }
