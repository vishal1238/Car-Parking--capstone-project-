# Dataset Summary — Parking Birmingham

- **Source file:** `dataset/parking.csv` (preserved unmodified)
- **Shape:** `35,717` rows × `4` columns
- **Columns:** `SystemCodeNumber` (str), `Capacity` (int64), `Occupancy` (int64), `LastUpdated` (str)
- **Unique Parking Locations:** `30`
- **Missing Values:** `0` across all columns
- **Invalid/Unparseable Timestamps:** `0`
- **Exact Duplicate Rows:** `216`
- **Capacity Range:** `220` to `4,675` (`0` rows with `Capacity <= 0`)
- **Occupancy Range:** `-8` to `4,327` (`12` rows with `Occupancy < 0`, `373` rows with `Occupancy > Capacity`)

## Sampling Intervals & Forecasting Suitability

- **30-minute & 60-minute Forecasting:** `31,801` consecutive observation intervals fall between `25` and `35` minutes (most commonly `26`, `27`, `33`, `34` minutes), which directly supports ~30-minute (1-step) and ~60-minute (2-step) forecasting.
- **Overnight Gaps & Irregularities:** `1,959` gaps exceed `120` minutes (e.g., `930` minutes overnight), reflecting non-24/7 reporting and occasional missing observation periods.

> **Note:** The Birmingham dataset does not contain PARKNOVA floor information (`Basement`, `Ground`, `First`). Floor-wise estimates in PARKNOVA will use general occupancy patterns scaled to each floor's capacity (`36` slots per floor, `108` total).
