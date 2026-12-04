from fastapi.testclient import TestClient
from app import app
from src.predict import predict_availability


def test_health():
    with TestClient(app) as client:
        r = client.get("/health")
        assert r.status_code == 200
        data = r.json()
        assert data["status"] == "ok"
        assert data["models_loaded"] is True


def test_predict_108_and_consistency():
    payload = {"total_slots": 108, "occupied_slots": 50, "timestamp": "2026-12-04T11:00:00+05:30"}
    with TestClient(app) as client:
        r = client.post("/predict", json=payload)
        assert r.status_code == 200
        api_data = r.json()
        direct_data = predict_availability(108, 50, "2026-12-04T11:00:00+05:30")
        assert api_data["forecasts"] == direct_data["forecasts"]
        assert api_data["forecast_supported"] is True


def test_predict_36():
    payload = {"total_slots": 36, "occupied_slots": 18, "timestamp": "2026-12-04T14:00:00+05:30"}
    with TestClient(app) as client:
        r = client.post("/predict", json=payload)
        assert r.status_code == 200
        assert r.json()["current_occupancy_pct"] == 50.0


def test_predict_invalid_inputs():
    with TestClient(app) as client:
        assert client.post("/predict", json={"total_slots": 0, "occupied_slots": 0, "timestamp": "2026-12-04T11:00:00"}).status_code == 422
        assert client.post("/predict", json={"total_slots": 108, "occupied_slots": -1, "timestamp": "2026-12-04T11:00:00"}).status_code == 422
        assert client.post("/predict", json={"total_slots": 36, "occupied_slots": 37, "timestamp": "2026-12-04T11:00:00"}).status_code == 422
        assert client.post("/predict", json={"total_slots": 108, "occupied_slots": 10, "timestamp": "not-a-date"}).status_code == 422


def test_predict_unsupported_hours():
    with TestClient(app) as client:
        r = client.post("/predict", json={"total_slots": 108, "occupied_slots": 20, "timestamp": "2026-12-04T22:00:00+05:30"})
        assert r.status_code == 200
        assert r.json()["forecast_supported"] is False
        assert len(r.json()["warnings"]) > 0


def test_heatmap_endpoint():
    with TestClient(app) as client:
        r = client.get("/heatmap")
        assert r.status_code == 200
        data = r.json()
        assert len(data["days"]) == 7
        assert len(data["hours"]) == 24


def test_peak_hours_endpoint():
    with TestClient(app) as client:
        r = client.get("/peak-hours")
        assert r.status_code == 200
        assert "busiest_hour" in r.json()


def test_model_info_endpoint():
    with TestClient(app) as client:
        r = client.get("/model-info")
        assert r.status_code == 200
        data = r.json()
        assert "metadata" in data
        assert "evaluation_metrics" in data
