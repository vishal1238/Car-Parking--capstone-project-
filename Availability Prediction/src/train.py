import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler


def evaluate_predictions(y_true, y_pred) -> dict:
    """Compute MAE, RMSE, R2, and MAE in occupancy percentage points."""
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.clip(np.asarray(y_pred, dtype=float), 0.0, 1.0)
    mae = float(mean_absolute_error(y_true, y_pred))
    rmse = float(np.sqrt(mean_squared_error(y_true, y_pred)))
    r2 = float(r2_score(y_true, y_pred))
    return {
        "mae": round(mae, 5),
        "rmse": round(rmse, 5),
        "r2": round(r2, 5),
        "mae_pct_points": round(mae * 100.0, 3),
    }


def train_and_select_for_horizon(
    horizon_label: str,
    train_df: pd.DataFrame,
    val_df: pd.DataFrame,
    test_df: pd.DataFrame,
    feature_cols: list[str],
    target_col: str,
):
    """Compare Persistence, Linear Regression, and tuned Random Forest on val, then evaluate best on test."""
    X_train, y_train = train_df[feature_cols], train_df[target_col]
    X_val, y_val = val_df[feature_cols], val_df[target_col]
    X_test, y_test = test_df[feature_cols], test_df[target_col]

    results = []

    # 1. Persistence baseline
    val_pers = evaluate_predictions(y_val, X_val["occupancy_rate"])
    test_pers = evaluate_predictions(y_test, X_test["occupancy_rate"])
    results.append({"horizon": horizon_label, "model": "Persistence", "split": "val", **val_pers})
    results.append({"horizon": horizon_label, "model": "Persistence", "split": "test", **test_pers})

    # 2. Linear Regression
    lr_pipe = Pipeline([("scaler", StandardScaler()), ("model", LinearRegression())])
    lr_pipe.fit(X_train, y_train)
    val_lr = evaluate_predictions(y_val, lr_pipe.predict(X_val))
    results.append({"horizon": horizon_label, "model": "LinearRegression", "split": "val", **val_lr})

    # 3. Random Forest Regressor (tuned on validation set)
    best_rf = None
    best_rf_val = None
    best_rf_params = None
    for n_est in [100, 200]:
        for max_d in [8, 12]:
            for min_leaf in [2, 5]:
                rf_pipe = Pipeline([
                    ("model", RandomForestRegressor(
                        n_estimators=n_est,
                        max_depth=max_d,
                        min_samples_leaf=min_leaf,
                        random_state=42,
                        n_jobs=-1,
                    ))
                ])
                rf_pipe.fit(X_train, y_train)
                metrics = evaluate_predictions(y_val, rf_pipe.predict(X_val))
                if best_rf_val is None or metrics["mae"] < best_rf_val["mae"]:
                    best_rf = rf_pipe
                    best_rf_val = metrics
                    best_rf_params = {"n_estimators": n_est, "max_depth": max_d, "min_samples_leaf": min_leaf}

    results.append({"horizon": horizon_label, "model": "RandomForest", "split": "val", **best_rf_val})

    # Select best ML model by validation MAE
    if best_rf_val["mae"] <= val_lr["mae"]:
        selected_name = "RandomForest"
        selected_pipe = best_rf
    else:
        selected_name = "LinearRegression"
        selected_pipe = lr_pipe

    test_pred = np.clip(selected_pipe.predict(X_test), 0.0, 1.0)
    test_metrics = evaluate_predictions(y_test, test_pred)
    results.append({"horizon": horizon_label, "model": f"{selected_name} (Selected)", "split": "test", **test_metrics})

    return {
        "selected_name": selected_name,
        "selected_pipe": selected_pipe,
        "best_rf_pipe": best_rf,
        "best_rf_params": best_rf_params,
        "results": results,
        "y_test": y_test.values,
        "y_test_pred": test_pred,
    }
