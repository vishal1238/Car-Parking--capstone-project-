# Model Training & Evaluation Summary — PARKNOVA Availability Prediction

## 1. Models Compared
- **Persistence Baseline:** Assumes future occupancy rate equals current `occupancy_rate`.
- **Linear Regression:** `StandardScaler` + `LinearRegression` pipeline.
- **Random Forest Regressor:** Tuned on the chronological validation set (`random_state=42`); best hyperparameters for both horizons: `n_estimators=200`, `max_depth=12`, `min_samples_leaf=5`.

## 2. Evaluation Results (`reports/model_performance.csv`)

### 30-Minute Horizon
| Model | Split | MAE | RMSE | R² | MAE (pp) |
| :--- | :--- | :---: | :---: | :---: | :---: |
| Persistence | Val | 0.03991 | 0.05591 | 0.95725 | 3.991 |
| LinearRegression | Val | 0.02484 | 0.03684 | 0.98143 | 2.484 |
| **RandomForest** | **Val** | **0.02019** | **0.03151** | **0.98642** | **2.019** |
| Persistence | Test | 0.03713 | 0.05291 | 0.95664 | 3.713 |
| **RandomForest (Selected)** | **Test** | **0.02218** | **0.03364** | **0.98247** | **2.218** |

### 60-Minute Horizon
| Model | Split | MAE | RMSE | R² | MAE (pp) |
| :--- | :--- | :---: | :---: | :---: | :---: |
| Persistence | Val | 0.07631 | 0.10600 | 0.84026 | 7.631 |
| LinearRegression | Val | 0.04456 | 0.06697 | 0.93624 | 4.456 |
| **RandomForest** | **Val** | **0.03548** | **0.05670** | **0.95429** | **3.548** |
| Persistence | Test | 0.07018 | 0.10028 | 0.84140 | 7.018 |
| **RandomForest (Selected)** | **Test** | **0.03931** | **0.06051** | **0.94226** | **3.931** |

## 3. Saved Artifacts
- `models/parking_30min.pkl` (Random Forest, reloaded & verified)
- `models/parking_60min.pkl` (Random Forest, reloaded & verified)
- `reports/model_performance.csv`
- `reports/model_metadata.json`
- Evaluation graphs in `reports/graphs/` (`actual_vs_pred_*`, `error_dist_*`, `residuals_*`, `rf_feature_importance_*`, `chronological_sample_*`, `model_performance_comparison.png`)

## 4. PARKNOVA Compatibility & Limitations
- Predicted occupancy rates (`0.0–1.0`) are converted to estimated occupied/available slots for PARKNOVA's **108 total slots** and **36 slots per floor** (`Basement`, `Ground`, `First`).
- These metrics reflect performance on the **Parking Birmingham** dataset (hours `7–16`); they do not represent actual PARKNOVA live accuracy until PARKNOVA-specific historical data is collected.
