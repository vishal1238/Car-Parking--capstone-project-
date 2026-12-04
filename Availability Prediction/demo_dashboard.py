import json
from datetime import datetime, date, time
from pathlib import Path
import altair as alt
import pandas as pd
import streamlit as st

from src.predict import predict_availability

BASE_DIR = Path(__file__).resolve().parent
HEATMAP_JSON = BASE_DIR / "reports" / "parking_demand_heatmap.json"
PEAK_JSON = BASE_DIR / "reports" / "peak_hours.json"
PERF_CSV = BASE_DIR / "reports" / "model_performance.csv"

st.set_page_config(page_title="PARKNOVA AI Prediction Lab", layout="wide", initial_sidebar_state="collapsed")

st.markdown(
    """
    <style>
    .stApp { background-color: #0B1220; color: #F1F5F9; }
    [data-testid="stSidebar"] { display: none; }
    .pn-card {
        background-color: #111C2C;
        border: 1px solid #1E293B;
        border-radius: 12px;
        padding: 18px 20px;
        margin-bottom: 12px;
    }
    .pn-label { color: #94A3B8; font-size: 0.88rem; margin-bottom: 6px; }
    .pn-val { font-size: 1.9rem; font-weight: 700; line-height: 1.2; }
    .pn-sub { color: #94A3B8; font-size: 0.82rem; margin-top: 6px; }
    div.stButton > button[kind="primary"] {
        background-color: #22D3EE !important;
        color: #0B1220 !important;
        font-weight: 700 !important;
        border: none !important;
        border-radius: 8px !important;
    }
    </style>
    """,
    unsafe_allow_html=True,
)

st.markdown("<h1 style='color:#F1F5F9; margin-bottom:0;'>PARKNOVA AI Prediction Lab</h1>", unsafe_allow_html=True)
st.markdown("<p style='color:#94A3B8; margin-top:4px; margin-bottom:20px;'>AI-powered parking occupancy and availability forecasting.</p>", unsafe_allow_html=True)

FLOOR_OPTIONS = {
    "All Floors: 108 slots": 108,
    "Basement: 36 slots": 36,
    "Ground Floor: 36 slots": 36,
    "First Floor: 36 slots": 36,
}

if "floor_choice" not in st.session_state:
    st.session_state.floor_choice = "All Floors: 108 slots"
if "occupied_slots" not in st.session_state:
    st.session_state.occupied_slots = 50
if "pred_date" not in st.session_state:
    st.session_state.pred_date = date(2026, 12, 4)
if "pred_time" not in st.session_state:
    st.session_state.pred_time = time(11, 0)

with st.container():
    c_floor, c_date, c_time = st.columns([2, 1, 1])
    with c_floor:
        floor_choice = st.selectbox("Parking Area", list(FLOOR_OPTIONS.keys()), key="floor_choice")
    capacity = FLOOR_OPTIONS[floor_choice]
    if st.session_state.occupied_slots > capacity:
        st.session_state.occupied_slots = capacity

    with c_date:
        sel_date = st.date_input("Date", key="pred_date")
    with c_time:
        sel_time = st.time_input("Current Time", key="pred_time")

    c_slider, c_count = st.columns([5, 1])
    with c_slider:
        occupied = st.slider("Currently Occupied Slots", min_value=0, max_value=capacity, key="occupied_slots")
    with c_count:
        st.markdown(f"<div style='padding-top:28px; font-size:1.15rem; font-weight:700; color:#22D3EE;'>{occupied}/{capacity}</div>", unsafe_allow_html=True)

    b1, b2 = st.columns([4, 1])
    with b1:
        predict_clicked = st.button("Predict Future Availability", type="primary", use_container_width=True)
    with b2:
        if st.button("Reset Inputs", use_container_width=True):
            st.session_state.floor_choice = "All Floors: 108 slots"
            st.session_state.occupied_slots = 50
            st.session_state.pred_date = date(2026, 12, 4)
            st.session_state.pred_time = time(11, 0)
            st.session_state.pop("last_result", None)
            st.rerun()

current_sig = (floor_choice, capacity, int(occupied), sel_date.isoformat(), sel_time.isoformat())

if predict_clicked or "last_result" not in st.session_state or st.session_state.get("last_sig") != current_sig:
    try:
        with st.spinner("Running ML occupancy forecast..."):
            ts_str = datetime.combine(sel_date, sel_time).isoformat()
            st.session_state.last_result = predict_availability(
                total_capacity=capacity,
                current_occupied=int(occupied),
                timestamp=ts_str,
            )
            st.session_state.last_sig = current_sig
    except Exception as exc:
        st.error(f"Prediction error: {exc}")
        st.stop()

res = st.session_state.last_result
f30 = res["forecasts"]["30min"]
f60 = res["forecasts"]["60min"]

if floor_choice != "All Floors: 108 slots":
    st.info(f"Showing **capacity-adjusted demonstration estimates** for **{floor_choice}**.")

for w in res["warnings"]:
    st.warning(w)

r1c1, r1c2 = st.columns(2)
with r1c1:
    st.markdown(
        f"<div class='pn-card'><div class='pn-label'>Current Occupancy Percentage</div>"
        f"<div class='pn-val' style='color:#F1F5F9;'>{res['input']['current_occupancy_pct']}%</div>"
        f"<div class='pn-sub'>{occupied} of {capacity} slots occupied</div></div>",
        unsafe_allow_html=True,
    )
with r1c2:
    st.markdown(
        f"<div class='pn-card'><div class='pn-label'>Currently Unoccupied Slots</div>"
        f"<div class='pn-val' style='color:#34D399;'>{res['input']['current_unoccupied']}</div>"
        f"<div class='pn-sub'>Not guaranteed bookable (reservations/maintenance may apply)</div></div>",
        unsafe_allow_html=True,
    )

r2c1, r2c2 = st.columns(2)
with r2c1:
    st.markdown(
        f"<div class='pn-card'><div class='pn-label'>Estimated Unoccupied Slots After 30 Minutes</div>"
        f"<div class='pn-val' style='color:#22D3EE;'>{f30['estimated_unoccupied_slots']} / {capacity}</div>"
        f"<div class='pn-sub'>Predicted occupancy: {f30['predicted_occupancy_pct']}% at {f30['forecast_timestamp'][11:16]}</div></div>",
        unsafe_allow_html=True,
    )
with r2c2:
    st.markdown(
        f"<div class='pn-card'><div class='pn-label'>Estimated Unoccupied Slots After 60 Minutes</div>"
        f"<div class='pn-val' style='color:#FBBF24;'>{f60['estimated_unoccupied_slots']} / {capacity}</div>"
        f"<div class='pn-sub'>Predicted occupancy: {f60['predicted_occupancy_pct']}% at {f60['forecast_timestamp'][11:16]}</div></div>",
        unsafe_allow_html=True,
    )

st.subheader("Occupancy Forecast")
order = ["Current occupancy", "After 30 minutes", "After 60 minutes"]
chart_df = pd.DataFrame({
    "Horizon": order,
    "Occupancy (%)": [
        res["input"]["current_occupancy_pct"],
        f30["predicted_occupancy_pct"],
        f60["predicted_occupancy_pct"],
    ],
    "Timestamp": [
        res["input"]["timestamp"][:16].replace("T", " "),
        f30["forecast_timestamp"][:16].replace("T", " "),
        f60["forecast_timestamp"][:16].replace("T", " "),
    ],
})
line_chart = (
    alt.Chart(chart_df)
    .mark_line(color="#22D3EE", strokeWidth=3, point=alt.OverlayMarkDef(color="#22D3EE", size=90, filled=True))
    .encode(
        x=alt.X("Horizon:N", sort=order, title="Forecast Horizon", axis=alt.Axis(labelAngle=0, labelColor="#94A3B8", titleColor="#F1F5F9")),
        y=alt.Y("Occupancy (%):Q", scale=alt.Scale(domain=[0, 100]), title="Occupancy (%)", axis=alt.Axis(grid=True, gridDash=[4, 4], gridColor="#1E293B", labelColor="#94A3B8", titleColor="#F1F5F9")),
        tooltip=["Horizon", "Timestamp", alt.Tooltip("Occupancy (%):Q", format=".2f")],
    )
    .properties(height=300, background="#111C2C")
    .configure_view(strokeWidth=0)
)
st.altair_chart(line_chart, use_container_width=True)

export_df = pd.DataFrame([
    {"horizon": "Current", "timestamp": res["input"]["timestamp"], "occupancy_pct": res["input"]["current_occupancy_pct"], "unoccupied_slots": res["input"]["current_unoccupied"]},
    {"horizon": "30min", "timestamp": f30["forecast_timestamp"], "occupancy_pct": f30["predicted_occupancy_pct"], "unoccupied_slots": f30["estimated_unoccupied_slots"]},
    {"horizon": "60min", "timestamp": f60["forecast_timestamp"], "occupancy_pct": f60["predicted_occupancy_pct"], "unoccupied_slots": f60["estimated_unoccupied_slots"]},
])
st.download_button("Download Prediction Results (CSV)", data=export_df.to_csv(index=False), file_name="parknova_prediction.csv", mime="text/csv")

st.subheader("Historical Parking Demand Heatmap (7×24)")
if HEATMAP_JSON.exists():
    hm_data = json.loads(HEATMAP_JSON.read_text(encoding="utf-8"))
    rows = []
    for day in hm_data["days"]:
        for h in hm_data["hours"]:
            val = hm_data["occupancy_pct_matrix"][day][h]
            cnt = hm_data["observation_count_matrix"][day][h]
            rows.append({
                "Day": day,
                "Hour": h,
                "Occupancy (%)": val,
                "Observations": cnt,
                "Status": "No Historical Data" if val is None else f"{val:.1f}%",
            })
    hm_long = pd.DataFrame(rows)
    base = alt.Chart(hm_long).encode(
        x=alt.X("Hour:O", title="Hour of Day (0–23)", axis=alt.Axis(labelAngle=0, labelColor="#94A3B8", titleColor="#F1F5F9")),
        y=alt.Y("Day:N", sort=hm_data["days"], title="Day of Week", axis=alt.Axis(labelColor="#94A3B8", titleColor="#F1F5F9")),
        tooltip=["Day", "Hour", "Status", "Observations"],
    )
    missing_layer = base.transform_filter(alt.datum["Occupancy (%)"] == None).mark_rect(color="#1E293B", stroke="#0B1220", strokeWidth=1)
    data_layer = base.transform_filter(alt.datum["Occupancy (%)"] != None).mark_rect(stroke="#0B1220", strokeWidth=1).encode(
        color=alt.Color("Occupancy (%):Q", scale=alt.Scale(scheme="viridis", domain=[0, 100]), legend=alt.Legend(title="Occupancy %", labelColor="#94A3B8", titleColor="#F1F5F9"))
    )
    st.altair_chart((missing_layer + data_layer).properties(height=280, background="#111C2C").configure_view(strokeWidth=0), use_container_width=True)
    st.caption("Legend: Dark slate cells (`#1E293B`) indicate **No Historical Data** (hours 00:00–06:59 and 17:00–23:59 were not recorded).")

if PEAK_JSON.exists():
    peak = json.loads(PEAK_JSON.read_text(encoding="utf-8"))
    st.markdown(
        f"**Busiest Hour:** `{peak['busiest_hour']['hour']:02d}:00` ({peak['busiest_hour']['avg_occupancy_pct']}%) · "
        f"**Least Busy Observed Hour:** `{peak['least_busy_hour']['hour']:02d}:00` ({peak['least_busy_hour']['avg_occupancy_pct']}%) · "
        f"**Busiest Day:** `{peak['busiest_day']['day']}` ({peak['busiest_day']['avg_occupancy_pct']}%) · "
        f"**Peak Hours (≥50%):** `{', '.join(f'{h:02d}:00' for h in peak['peak_hours_above_50pct'])}`"
    )

st.subheader("Model Performance (Regression Evaluation)")
if PERF_CSV.exists():
    perf_df = pd.read_csv(PERF_CSV)
    rf_30 = perf_df[(perf_df["horizon"] == "30min") & (perf_df["split"] == "test") & (perf_df["model"].str.contains("RandomForest"))].iloc[0]
    rf_60 = perf_df[(perf_df["horizon"] == "60min") & (perf_df["split"] == "test") & (perf_df["model"].str.contains("RandomForest"))].iloc[0]

    m1, m2 = st.columns(2)
    with m1:
        st.markdown(
            f"<div class='pn-card'><div class='pn-label'>Random Forest 30-Minute Model (Test Set)</div>"
            f"<div class='pn-val' style='color:#22D3EE;'>R² = {rf_30['r2']:.4f}</div>"
            f"<div class='pn-sub'>MAE: {rf_30['mae']:.5f} ({rf_30['mae_pct_points']:.2f} pp) · RMSE: {rf_30['rmse']:.5f}</div></div>",
            unsafe_allow_html=True,
        )
    with m2:
        st.markdown(
            f"<div class='pn-card'><div class='pn-label'>Random Forest 60-Minute Model (Test Set)</div>"
            f"<div class='pn-val' style='color:#FBBF24;'>R² = {rf_60['r2']:.4f}</div>"
            f"<div class='pn-sub'>MAE: {rf_60['mae']:.5f} ({rf_60['mae_pct_points']:.2f} pp) · RMSE: {rf_60['rmse']:.5f}</div></div>",
            unsafe_allow_html=True,
        )

    with st.expander("Complete Model Comparison Table"):
        st.dataframe(perf_df, use_container_width=True)

with st.expander("Dataset Information & Model Details"):
    st.write("- **Source:** UCI Parking Birmingham (`35,116` cleaned records across `30` locations, `2016-10-04` to `2016-12-19`).")
    st.write("- **Models:** `models/parking_30min.pkl` and `models/parking_60min.pkl` (Random Forest Regressors).")
    st.write(f"- **Prediction Timestamp:** `{res['input']['timestamp']}` | **30m:** `{f30['forecast_timestamp']}` | **60m:** `{f60['forecast_timestamp']}`")

st.info(
    "**Data Source & Limitations:** Models were trained on the UCI Parking Birmingham dataset (Oct–Dec 2016, hours 07:00–16:59). "
    "PARKNOVA predictions are capacity-adjusted demonstration estimates; floor-specific historical patterns have not been learned, "
    "and unoccupied slots are not guaranteed bookable slots."
)
