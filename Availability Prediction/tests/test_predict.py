import pytest
from src.predict import load_models, predict_availability


def test_model_loading():
    m30, m60, meta = load_models()
    assert m30 is not None
    assert m60 is not None
    assert "models" in meta


def test_empty_parking_108():
    res = predict_availability(108, 0, "2026-12-04T10:00:00")
    assert res["input"]["current_occupancy_pct"] == 0.0
    assert 0 <= res["forecasts"]["30min"]["estimated_unoccupied_slots"] <= 108
    assert 0 <= res["forecasts"]["60min"]["estimated_unoccupied_slots"] <= 108


def test_full_parking_108():
    res = predict_availability(108, 108, "2026-12-04T10:00:00")
    assert res["input"]["current_occupancy_pct"] == 100.0
    assert 0.0 <= res["forecasts"]["30min"]["predicted_occupancy_rate"] <= 1.0
    assert 0.0 <= res["forecasts"]["60min"]["predicted_occupancy_rate"] <= 1.0


def test_partial_occupancy_36():
    res = predict_availability(36, 18, "2026-12-04T14:00:00")
    assert res["input"]["current_occupancy_pct"] == 50.0
    assert res["forecasts"]["30min"]["estimated_occupied_slots"] + res["forecasts"]["30min"]["estimated_unoccupied_slots"] == 36


def test_invalid_occupied_slots():
    with pytest.raises(ValueError):
        predict_availability(108, -1, "2026-12-04T10:00:00")
    with pytest.raises(ValueError):
        predict_availability(36, 37, "2026-12-04T10:00:00")


def test_invalid_capacity():
    with pytest.raises(ValueError):
        predict_availability(0, 0, "2026-12-04T10:00:00")
    with pytest.raises(ValueError):
        predict_availability(-10, 0, "2026-12-04T10:00:00")


def test_unsupported_forecast_times():
    res = predict_availability(108, 20, "2026-12-04T22:00:00")
    assert res["unsupported_hours"] is True
    assert len(res["warnings"]) > 0


def test_consistent_prediction_outputs():
    r1 = predict_availability(108, 54, "2026-12-04T12:30:00")
    r2 = predict_availability(108, 54, "2026-12-04T12:30:00")
    assert r1["forecasts"] == r2["forecasts"]
