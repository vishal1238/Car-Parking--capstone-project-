# SmartPark / PARKNOVA Availability Prediction Module

Independent AI/ML-based parking availability prediction module for predicting parking occupancy and available parking slots after **30 minutes** and **60 minutes**.

## Running the Streamlit Dashboard

```powershell
& "Availability Prediction\.venv\Scripts\streamlit.exe" run "Availability Prediction\demo_dashboard.py"
```

## Running the FastAPI Service (Port 8000)

```powershell
cd "Availability Prediction"
.\.venv\Scripts\uvicorn.exe app:app --host 0.0.0.0 --port 8000
```

- Swagger UI: `http://127.0.0.1:8000/docs`
- ReDoc: `http://127.0.0.1:8000/redoc`

## Running Automated Tests

```powershell
$env:PYTHONPATH="Availability Prediction"
& "Availability Prediction\.venv\Scripts\python.exe" -m pytest "Availability Prediction\tests" -v
```

## Transferring to Another Computer (Without `.venv`)

1. Copy the `Availability Prediction/` folder (excluding `.venv/`).
2. Create a new Python 3.12 virtual environment:
   ```powershell
   py -3.12 -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   ```
