import json
from pathlib import Path
import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from features import extract_inference_features
from train import evaluate_predictions

BASE_DIR = Path(__file__).resolve().parent.parent
CLEAN_PATH = BASE_DIR / "dataset" / "cleaned_parking.csv"
MODEL_PATH = BASE_DIR / "models" / "parking_future.pkl"
META_PATH = BASE_DIR / "reports" / "future_model_metadata.json"

FUTURE_FEATURES = ["hour", "minute", "day_of_week", "is_weekend", "hour_sin", "hour_cos", "dow_sin", "dow_cos"]


def train_future_model():
    df = pd.read_csv(CLEAN_PATH)
    df = extract_inference_features(df).sort_values("LastUpdated").reset_index(drop=True)

    t_min, t_max = df["LastUpdated"].min(), df["LastUpdated"].max()
    train_end = t_min + (t_max - t_min) * 0.70
    val_end = t_min + (t_max - t_min) * 0.85

    train_df = df[df["LastUpdated"] <= train_end]
    val_df = df[(df["LastUpdated"] > train_end) & (df["LastUpdated"] <= val_end)]
    test_df = df[df["LastUpdated"] > val_end]

    X_tr, y_tr = train_df[FUTURE_FEATURES], train_df["occupancy_rate"]
    X_va, y_va = val_df[FUTURE_FEATURES], val_df["occupancy_rate"]
    X_te, y_te = test_df[FUTURE_FEATURES], test_df["occupancy_rate"]

    # 1. Historical Day-Hour Average Baseline
    dh_avg = train_df.groupby(["day_of_week", "hour"])["occupancy_rate"].mean().to_dict()
    global_mean = float(y_tr.mean())
    val_dh_pred = [dh_avg.get((r.day_of_week, r.hour), global_mean) for r in val_df.itertuples()]
    test_dh_pred = [dh_avg.get((r.day_of_week, r.hour), global_mean) for r in test_df.itertuples()]
    dh_val_m = evaluate_predictions(y_va, val_dh_pred)
    dh_test_m = evaluate_predictions(y_te, test_dh_pred)

    # 2. Linear Regression
    lr = Pipeline([("scaler", StandardScaler()), ("model", LinearRegression())])
    lr.fit(X_tr, y_tr)
    lr_val_m = evaluate_predictions(y_va, lr.predict(X_va))

    # 3. Random Forest Regressor
    rf = Pipeline([("model", RandomForestRegressor(n_estimators=200, max_depth=10, min_samples_leaf=5, random_state=42, n_jobs=-1))])
    rf.fit(X_tr, y_tr)
    rf_val_m = evaluate_predictions(y_va, rf.predict(X_va))
    rf_test_m = evaluate_predictions(y_te, rf.predict(X_te))

    joblib.dump(rf, MODEL_PATH)

    meta = {
        "model_path": "models/parking_future.pkl",
        "algorithm": "RandomForestRegressor",
        "features": FUTURE_FEATURES,
        "splits": {"train": len(train_df), "val": len(val_df), "test": len(test_df)},
        "evaluation": {
            "day_hour_baseline_val": dh_val_m,
            "day_hour_baseline_test": dh_test_m,
            "linear_regression_val": lr_val_m,
            "random_forest_val": rf_val_m,
            "random_forest_test": rf_test_m,
        },
        "limitations": "Trained on UCI Parking Birmingham (Oct-Dec 2016, hours 07:00-16:59). Historical-pattern estimate only.",
    }
    META_PATH.write_text(json.dumps(meta, indent=2), encoding="utf-8")
    print("Saved", MODEL_PATH)
    print("RF Test:", rf_test_m)


if __name__ == "__main__":
    train_future_model()
