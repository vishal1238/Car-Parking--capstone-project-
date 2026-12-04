import numpy as np
import pandas as pd

FEATURE_COLUMNS = [
    "occupancy_rate",
    "hour",
    "minute",
    "day_of_week",
    "is_weekend",
    "hour_sin",
    "hour_cos",
    "dow_sin",
    "dow_cos",
]


def extract_inference_features(df: pd.DataFrame) -> pd.DataFrame:
    """Extract inference-compatible time and occupancy features."""
    out = df.copy()
    ts = pd.to_datetime(out["LastUpdated"])
    out["LastUpdated"] = ts
    if "occupancy_rate" not in out.columns:
        out["occupancy_rate"] = out["Occupancy"] / out["Capacity"]
    out["hour"] = ts.dt.hour
    out["minute"] = ts.dt.minute
    out["day_of_week"] = ts.dt.dayofweek
    out["is_weekend"] = out["day_of_week"].isin([5, 6]).astype(int)
    out["hour_sin"] = np.sin(2 * np.pi * out["hour"] / 24.0)
    out["hour_cos"] = np.cos(2 * np.pi * out["hour"] / 24.0)
    out["dow_sin"] = np.sin(2 * np.pi * out["day_of_week"] / 7.0)
    out["dow_cos"] = np.cos(2 * np.pi * out["day_of_week"] / 7.0)
    return out


def match_future_target(
    df: pd.DataFrame,
    horizon_minutes: int,
    tolerance_minutes: int = 5,
    target_col: str = "target_occupancy",
) -> pd.DataFrame:
    """Match each row to the closest future observation within horizon +/- tolerance."""
    df_sorted = df.sort_values(["SystemCodeNumber", "LastUpdated"]).reset_index(drop=True)
    target_delta = pd.Timedelta(minutes=horizon_minutes)
    tol_delta = pd.Timedelta(minutes=tolerance_minutes)

    matched_rows = []
    for _, group in df_sorted.groupby("SystemCodeNumber", sort=False):
        times = group["LastUpdated"].values
        rates = group["occupancy_rate"].values
        n = len(group)
        j = 0
        for i in range(n):
            t_target = times[i] + np.timedelta64(horizon_minutes, "m")
            t_min = t_target - np.timedelta64(tolerance_minutes, "m")
            t_max = t_target + np.timedelta64(tolerance_minutes, "m")

            while j < n and times[j] < t_min:
                j += 1

            best_idx = -1
            best_diff = None
            k = j
            while k < n and times[k] <= t_max:
                diff = abs(times[k] - t_target)
                if best_diff is None or diff < best_diff:
                    best_diff = diff
                    best_idx = k
                k += 1

            if best_idx != -1:
                row = group.iloc[i].to_dict()
                row[target_col] = float(rates[best_idx])
                row["target_timestamp"] = pd.Timestamp(times[best_idx])
                row["matched_horizon_min"] = (
                    pd.Timestamp(times[best_idx]) - pd.Timestamp(times[i])
                ).total_seconds() / 60.0
                matched_rows.append(row)

    return pd.DataFrame(matched_rows)


def chronological_split(
    df: pd.DataFrame,
    train_frac: float = 0.70,
    val_frac: float = 0.15,
):
    """Split chronologically by timestamp, ensuring targets do not cross split boundaries."""
    t_min = df["LastUpdated"].min()
    t_max = df["LastUpdated"].max()
    total_span = t_max - t_min
    train_end = t_min + total_span * train_frac
    val_end = t_min + total_span * (train_frac + val_frac)

    train_df = df[(df["LastUpdated"] <= train_end) & (df["target_timestamp"] <= train_end)].copy()
    val_df = df[
        (df["LastUpdated"] > train_end)
        & (df["LastUpdated"] <= val_end)
        & (df["target_timestamp"] <= val_end)
    ].copy()
    test_df = df[df["LastUpdated"] > val_end].copy()

    return train_df, val_df, test_df, {"t_min": t_min, "train_end": train_end, "val_end": val_end, "t_max": t_max}
