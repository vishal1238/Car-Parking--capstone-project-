# Preprocessing Summary — Parking Birmingham

- **Input:** `dataset/parking.csv` (`35,717` rows × `4` columns)
- **Output:** `dataset/cleaned_parking.csv` (`35,116` rows × `6` columns)
- **Total Rows Removed:** `601` (`1.68%`)

## Preprocessing Decisions & Rationale

1. **Timestamp Parsing (`LastUpdated`):** Converted to `datetime` with `errors='coerce'`. `0` invalid timestamps were found/dropped.
2. **Missing Required Values:** Checked `SystemCodeNumber`, `Capacity`, `Occupancy`, `LastUpdated`. `0` rows dropped.
3. **Invalid Numeric Records:** Removed `385` rows violating physical constraints (`12` with `Occupancy < 0`, `373` with `Occupancy > Capacity`, `0` with `Capacity <= 0`).
4. **Exact Duplicates:** Removed `216` exact duplicate rows.
5. **Conflicting `(SystemCodeNumber, LastUpdated)` Records:** Documented rule to keep the last recorded observation; `0` conflicting rows remained after exact duplicate removal.
6. **Sorting:** Sorted ascending by `SystemCodeNumber` and `LastUpdated` to preserve chronological order per parking location.
7. **Feature Engineering:**
   - `occupancy_rate = Occupancy / Capacity`
   - `available_slots = Capacity - Occupancy`
