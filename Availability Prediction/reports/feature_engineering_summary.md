# Feature Engineering Summary — PARKNOVA Availability Prediction

## 1. Final Feature Names & Order (9 Features)
1. `occupancy_rate`
2. `hour`
3. `minute`
4. `day_of_week`
5. `is_weekend`
6. `hour_sin`
7. `hour_cos`
8. `dow_sin`
9. `dow_cos`

*(Location identifiers and raw capacity are excluded so the model generalizes to PARKNOVA's 108-slot / 36-slot-per-floor setup.)*

## 2. Target Construction & Forecast Tolerance
- **Method:** For each observation at `(SystemCodeNumber, t)`, match the closest future observation from the same `SystemCodeNumber` within `±5` minutes of the target horizon (`25–35` min for `target_occupancy_30min`; `55–65` min for `target_occupancy_60min`).
- **No Overnight Crossing / No Fabrication:** Rows without a valid future match are removed.
  - **30-min horizon:** `31,327` matched records (`3,789` removed)
  - **60-min horizon:** `23,944` matched records (`11,172` removed)

## 3. Chronological Splits & Data Leakage Checks
- **Split Strategy:** 70% train / 15% validation / 15% test by timestamp, with strict assertions that `target_timestamp <= train_end` for training and `target_timestamp <= val_end` for validation.
- **30-min Splits:** `train = 22,597`, `val = 3,792`, `test = 4,938` (`2016-10-04 07:59:00` to `2016-12-19 16:03:00`)
- **60-min Splits:** `train = 17,139`, `val = 3,067`, `test = 3,738` (`2016-10-04 07:59:00` to `2016-12-19 15:29:00`)

## 4. Inference Input Requirements
At inference time, the model requires only:
- `occupancy_rate` (float in `[0.0, 1.0]`, computed as `current_occupancy / total_capacity`)
- `timestamp` (ISO-8601 datetime string, from which `hour`, `minute`, `day_of_week`, `is_weekend`, `hour_sin`, `hour_cos`, `dow_sin`, `dow_cos` are derived)
