import json
from contextlib import asynccontextmanager
from pathlib import Path
import pandas as pd
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from src.predict import load_models, predict_availability, predict_future_window, predict_week_heatmap

BASE_DIR = Path(__file__).resolve().parent
HEATMAP_PATH = BASE_DIR / "reports" / "parking_demand_heatmap.json"
PEAK_HOURS_PATH = BASE_DIR / "reports" / "peak_hours.json"
PERF_CSV_PATH = BASE_DIR / "reports" / "model_performance.csv"
METADATA_PATH = BASE_DIR / "reports" / "model_metadata.json"

APP_VERSION = "1.0.0"
_models_state = {"loaded": False, "error": None, "metadata": {}}


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        _, _, meta = load_models()
        _models_state["loaded"] = True
        _models_state["metadata"] = meta
    except Exception as exc:
        _models_state["loaded"] = False
        _models_state["error"] = str(exc)
    yield


app = FastAPI(
    title="PARKNOVA Availability Prediction API",
    description="FastAPI service exposing 30-minute and 60-minute parking occupancy predictions, historical 7×24 demand heatmap, and model metrics.",
    version=APP_VERSION,
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)


class PredictRequest(BaseModel):
    total_slots: int = Field(..., gt=0, example=108, description="Total parking capacity (e.g., 108 for all floors, 36 for a single floor).")
    occupied_slots: int = Field(..., ge=0, example=50, description="Currently occupied parking slots.")
    timestamp: str = Field(..., example="2026-12-04T11:00:00+05:30", description="Current local timestamp in ISO-8601 format.")


@app.get("/health", summary="Service and model health check")
def health():
    return {
        "status": "ok" if _models_state["loaded"] else "degraded",
        "models_loaded": _models_state["loaded"],
        "error": _models_state["error"],
        "version": APP_VERSION,
    }


@app.post("/predict", summary="Predict parking occupancy after 30 and 60 minutes")
def predict(req: PredictRequest):
    if not _models_state["loaded"]:
        raise HTTPException(status_code=503, detail=f"Models not loaded: {_models_state['error']}")
    if req.occupied_slots > req.total_slots:
        raise HTTPException(status_code=422, detail=f"occupied_slots ({req.occupied_slots}) cannot exceed total_slots ({req.total_slots}).")
    try:
        res = predict_availability(
            total_capacity=req.total_slots,
            current_occupied=req.occupied_slots,
            timestamp=req.timestamp,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Prediction error: {exc}") from exc

    return {
        "current_occupancy_pct": res["input"]["current_occupancy_pct"],
        "current_unoccupied_slots": res["input"]["current_unoccupied"],
        "forecasts": res["forecasts"],
        "forecast_supported": not res["unsupported_hours"],
        "warnings": res["warnings"],
        "model_info": res["model_info"],
        "data_source": "UCI Parking Birmingham (2016-10-04 to 2016-12-19, hours 07:00-16:59)",
        "demonstration_status": "Capacity-adjusted demonstration estimate (no local PARKNOVA historical data)",
        "limitations": res["limitations"],
    }


class FuturePredictRequest(BaseModel):
    total_slots: int = Field(..., gt=0, json_schema_extra={"example": 108})
    arrival_timestamp: str = Field(..., json_schema_extra={"example": "2026-12-06T14:00:00+05:30"})
    departure_timestamp: str = Field(..., json_schema_extra={"example": "2026-12-06T16:00:00+05:30"})
    floor: str | None = Field(default=None, json_schema_extra={"example": "Basement"})


@app.post("/predict-future", summary="Predict future parking occupancy for an arrival/departure window")
def predict_future(req: FuturePredictRequest):
    if not _models_state["loaded"]:
        raise HTTPException(status_code=503, detail=f"Models not loaded: {_models_state['error']}")
    try:
        res = predict_future_window(
            total_capacity=req.total_slots,
            arrival_timestamp=req.arrival_timestamp,
            departure_timestamp=req.departure_timestamp,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Future prediction error: {exc}") from exc

    return {
        **res,
        "floor": req.floor or "All Floors",
        "data_source": "UCI Parking Birmingham (2016-10-04 to 2016-12-19, hours 07:00-16:59)",
    }


class WeekHeatmapRequest(BaseModel):
    arrival_date: str = Field(..., json_schema_extra={"example": "2026-12-06"})
    total_slots: int = Field(default=108, gt=0, json_schema_extra={"example": 108})


@app.post("/predict-heatmap-week", summary="Generate 7x24 AI-predicted demand heatmap for the week of arrival_date")
def predict_heatmap_week(req: WeekHeatmapRequest):
    if not _models_state["loaded"]:
        raise HTTPException(status_code=503, detail=f"Models not loaded: {_models_state['error']}")
    try:
        return predict_week_heatmap(arrival_date=req.arrival_date, total_capacity=req.total_slots)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Weekly heatmap error: {exc}") from exc


@app.get("/heatmap", summary="Get 7x24 historical parking demand heatmap")
def get_heatmap():
    if not HEATMAP_PATH.exists():
        raise HTTPException(status_code=404, detail="Heatmap file not found.")
    return json.loads(HEATMAP_PATH.read_text(encoding="utf-8"))


@app.get("/peak-hours", summary="Get historical peak parking hours")
def get_peak_hours():
    if not PEAK_HOURS_PATH.exists():
        raise HTTPException(status_code=404, detail="Peak hours file not found.")
    return json.loads(PEAK_HOURS_PATH.read_text(encoding="utf-8"))


@app.get("/model-info", summary="Get selected model types, test metrics, and limitations")
def get_model_info():
    if not METADATA_PATH.exists() or not PERF_CSV_PATH.exists():
        raise HTTPException(status_code=404, detail="Model metadata or performance file not found.")
    metadata = json.loads(METADATA_PATH.read_text(encoding="utf-8"))
    perf_df = pd.read_csv(PERF_CSV_PATH)
    return {
        "metadata": metadata,
        "evaluation_metrics": perf_df.to_dict(orient="records"),
        "limitations": (
            "Models were trained on UCI Parking Birmingham data (hours 07:00-16:59). "
            "Floor-specific PARKNOVA patterns have not been learned."
        ),
    }
