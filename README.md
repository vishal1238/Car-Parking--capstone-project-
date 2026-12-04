# PARKNOVA — Smart Parking, IoT Telemetry & AI Availability Prediction

PARKNOVA is an end-to-end Smart Parking Management System combining a **MERN** web platform (**React, Express.js, MongoDB, Socket.IO**), a **Python FastAPI** machine learning microservice (**Random Forest Regression**), **ESP32 + HC-SR04** IoT hardware telemetry, **Razorpay** payments, **Cloudflare Turnstile** bot protection, and a **Gemini-powered RAG AI Voice Assistant**.

---

## Table of Contents

- [Key Features](#key-features)
- [System Architecture](#system-architecture)
- [Core Workflows](#core-workflows)
  - [1. Reservation & Payment Workflow](#1-reservation--payment-workflow)
  - [2. IoT Hardware & Real-Time Telemetry Workflow](#2-iot-hardware--real-time-telemetry-workflow)
  - [3. AI/ML Prediction & Occupancy History Workflow](#3-aiml-prediction--occupancy-history-workflow)
  - [4. AI Voice Chatbot (RAG) Workflow](#4-ai-voice-chatbot-rag-workflow)
- [Tech Stack](#tech-stack)
- [Repository Structure](#repository-structure)
- [Prerequisites & Quick Start (Windows)](#prerequisites--quick-start-windows)
- [Environment Variables](#environment-variables)
- [API & Real-Time Events Reference](#api--real-time-events-reference)
- [Testing & Verification](#testing--verification)
- [Current Limitations](#current-limitations)

---

## Key Features

- **Real-Time Slot Management (`108` Slots):** 3 floors (`Basement`, `Ground`, `First`) with `36` slots per floor (`B-01`–`B-36`, `G-01`–`G-36`, `F-01`–`F-36`), EV-charging bays, vehicle-type tags (`car`, `motorcycle`, `van`), and live Socket.IO updates.
- **Smart Reservations & Dynamic Pricing:** Window-based availability checks, overlap prevention, smart slot recommendations, dynamic pricing quotes, booking modification/cancellation, and automated reservation expiration.
- **Razorpay Payment Integration:** Server-side order creation (`POST /api/payments/create-order`) and HMAC signature verification (`POST /api/payments/verify-and-book`) before confirming bookings.
- **ESP32 IoT Sensor Integration:** 4-bay ultrasonic (`HC-SR04`) + Red/Green LED controller with median filtering, debouncing, device heartbeats, stale-device monitoring, anomaly detection, and unauthorized-parking alerts.
- **AI/ML Availability Forecasting:**
  - **30-minute & 60-minute** short-term occupancy forecasts (`parking_30min.pkl`, `parking_60min.pkl`).
  - **Multi-day future window** availability prediction (`parking_future.pkl`).
  - **7×24 Demand Heatmaps** (historical & AI-predicted weekly heatmaps) and peak-hour analysis.
- **15-Minute Occupancy History & Reports:** Automated MongoDB snapshots (`parking_occupancy_history`) plus downloadable **PDF** (`jspdf` + `jspdf-autotable`) and **CSV** reports for predictions, analytics, reservations, and ML model metrics.
- **AI Voice Chatbot (RAG):** Hybrid vector (`text-embedding-004`) + token-cosine retrieval over private PDFs in `server/private_kb/` combined with live MongoDB slot/reservation context.
- **Admin Operations & Simulation Lab:** Admin dashboard for slot/area/pricing management, IoT device & alert resolution, support tickets, feedback, audit logs, and an interactive **Simulation Lab** (`/simulation`) to test floor occupancy scenarios.

---

## System Architecture

```mermaid
flowchart TB
  subgraph Edge["Edge / IoT Layer"]
    ESP["ESP32 DevKit V1<br/>(4x HC-SR04 + Red/Green LEDs)"]
  end

  subgraph Frontend["Client Layer (Vite + React :5173)"]
    UI["React SPA<br/>(Dashboard, Analytics, Simulation Lab, Support, Admin)"]
    ChatUI["AI Voice Chatbot"]
    TurnstileUI["Cloudflare Turnstile Widget"]
  end

  subgraph Backend["API & Real-Time Layer (Node.js + Express :5000)"]
    API["Express REST API (/api/*)"]
    WS["Socket.IO Server"]
    Schedulers["Background Schedulers<br/>(Reservations, 15m History, IoT Health)"]
    RAG["RAG Service + Private KB"]
  end

  subgraph Data["Data Layer"]
    Mongo[("MongoDB (smartpark)")]
  end

  subgraph ML["ML Microservice (Python FastAPI :8000)"]
    FastAPI["FastAPI Server (/predict, /predict-future, /heatmap, /model-info)"]
    PKL["Random Forest Models (.pkl)<br/>(30m, 60m, Future)"]
  end

  subgraph External["External Services"]
    Razorpay["Razorpay API"]
    Gemini["Google Gemini API<br/>(Embeddings & LLM)"]
    CF["Cloudflare Turnstile API"]
  end

  ESP -->|"POST /api/iot/sensor-data<br/>POST /api/iot/device-heartbeat"| API
  UI <-->|"REST (/api/*)"| API
  UI <-->|"WebSocket Events"| WS
  ChatUI -->|"POST /api/chat/ask"| API
  TurnstileUI -->|"Token"| API

  API <-->|"Mongoose ODM"| Mongo
  Schedulers <-->|"Read/Write"| Mongo
  Schedulers -->|"Emit Alerts/Updates"| WS

  API -->|"HTTP JSON"| FastAPI
  FastAPI -->|"Joblib"| PKL

  API <-->|"Orders & Signature Verify"| Razorpay
  RAG <-->|"Embeddings & Answers"| Gemini
  API -->|"Siteverify"| CF
```

---

## Core Workflows

### 1. Reservation & Payment Workflow

```mermaid
sequenceDiagram
  actor Driver
  participant Client as React Client
  participant Express as Express API
  participant DB as MongoDB
  participant Razorpay as Razorpay API
  participant IO as Socket.IO

  Driver->>Client: Select floor, time window, vehicle type, EV need
  Client->>Express: GET /api/reservations/availability & POST /api/reservations/quote
  Express->>DB: Check ParkingSlot & overlapping Reservations + PricingConfig
  Express-->>Client: Available slots & dynamic price quote

  Driver->>Client: Confirm booking & pay
  Client->>Express: POST /api/payments/create-order
  Express->>Razorpay: Create order (amount in paise)
  Razorpay-->>Express: Order ID
  Express-->>Client: Order payload + Key ID

  Driver->>Razorpay: Complete checkout in browser
  Client->>Express: POST /api/payments/verify-and-book (payment_id, order_id, signature)
  Express->>Express: Verify HMAC SHA-256 signature
  Express->>DB: Create Reservation (SP-YYYYMMDD-XXXX) & update slot if immediate
  Express->>IO: Emit slot/reservation update
  Express-->>Client: Confirmed booking receipt
```

### 2. IoT Hardware & Real-Time Telemetry Workflow

1. **Sampling (`esp32_smartpark.ino`):** Every `500 ms`, the ESP32 triggers 4 `HC-SR04` ultrasonic sensors (`B-01`–`B-04`), takes `5` readings per sensor, computes the median distance, and requires `3` consecutive matching samples (`DEBOUNCE_COUNT = 3`) before confirming a state change. Local Red/Green LEDs update immediately.
2. **Ingestion (`POST /api/iot/sensor-data` & `POST /api/iot/device-heartbeat`):** Authenticated via `deviceAuthMiddleware` (`x-device-key` / `DEVICE_API_KEY`).
3. **Validation & Processing (`server/services/iotService.js`):**
   - Distances outside `0–500 cm` increment `device.failureCount`, mark the device `degraded` after 3 failures, and log an `invalid_reading` `Anomaly`.
   - Valid readings are stored in `SensorReading`, and the target `ParkingSlot` transitions to `occupied`, `reserved`, `ev_charging`, or `available` (preserving `maintenance` slots).
   - **Unauthorized Parking Detection:** If a sensor reports `OCCUPIED` on a slot with no active `Reservation`, an `UnauthorizedAlert` and admin `Notification` are created.
4. **Live Broadcast & Stale Check:** `Socket.IO` emits `slot_status_changed`, `sensor_reading`, `device_status_changed`, `anomaly_detected`, and `unauthorized_parking_alert`. Every `30 s`, `checkStaleDevicesAndSensors` flags devices silent longer than `IOT_STALE_MS` (`90000 ms` default).

### 3. AI/ML Prediction & Occupancy History Workflow

- **Short-Term & Future Predictions:**
  1. React (`AnalyticsPage.jsx`) requests `/api/ml/occupancy-prediction`, `/api/ml/predict-future`, `/api/ml/heatmap`, or `/api/ml/predicted-heatmap`.
  2. Express (`analyticsController.js`) queries live MongoDB `ParkingSlot` counts (excluding `offline` and `maintenance` slots from operational capacity) and active `Reservation` records.
  3. Express forwards operational totals to FastAPI (`http://127.0.0.1:8000`), which runs the pre-trained `RandomForestRegressor` models (`parking_30min.pkl`, `parking_60min.pkl`, `parking_future.pkl`).
  4. Express subtracts active/upcoming MongoDB reservations from the predicted unoccupied count to return realistic bookable capacity.
- **15-Minute Occupancy History (`occupancyHistoryService.js`):**
  - Started automatically in `server/server.js` after MongoDB connects.
  - Records exact floor-level `ParkingSlot` counts every 15 minutes into `parking_occupancy_history` with a unique index on `{ floor, dataSource, timestamp }`.
  - Exposed via `/api/history/summary`, `/api/history/records`, and `/api/history/export` (CSV).

### 4. AI Voice Chatbot (RAG) Workflow

1. **Knowledge Ingestion (`npm --prefix server run ingest:kb`):** Reads `.pdf` files from `server/private_kb/`, extracts and chunks text (`700` chars, `120` overlap), generates embeddings via Gemini `text-embedding-004` (when `GEMINI_API_KEY` is set), and stores them in `KnowledgeChunk`.
2. **Query Handling (`POST /api/chat/ask`):**
   - `ragService.js` ranks `KnowledgeChunk` documents using vector cosine similarity (or token-cosine fallback) and injects live MongoDB slot/reservation summaries.
   - Sends the grounded context + recent conversation history to Gemini to produce a concise response without exposing internal file paths.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, Vite 6, Tailwind CSS, React Router 7, Lucide Icons, Socket.IO Client, jsPDF & jspdf-autotable |
| **Backend** | Node.js (ESM), Express 4, Mongoose 8, Socket.IO 4, JWT (`jsonwebtoken`), `bcryptjs`, Helmet, CORS, Morgan |
| **Database** | MongoDB |
| **AI / ML Service** | Python 3.12, FastAPI, Uvicorn, scikit-learn, pandas, numpy, joblib, Pydantic, Streamlit (optional demo) |
| **IoT Hardware** | ESP32 DevKit V1 (Arduino C++), 4× HC-SR04 Ultrasonic Sensors, 1kΩ/2kΩ Voltage Dividers, Red/Green LEDs |
| **Integrations** | Google Gemini API (RAG embeddings & chat), Razorpay (payments), Cloudflare Turnstile (auth bot protection) |

---

## Repository Structure

```text
Car Parking/
├── client/                          # React + Vite frontend (:5173)
│   ├── src/
│   │   ├── auth/                    # AuthContext
│   │   ├── components/              # AiVoiceChatbot, DemandHeatmapSection, ParkingHistorySection, Modal, etc.
│   │   ├── constants/               # Parking floor/slot constants
│   │   ├── pages/                   # Home, AuthPage, Dashboard, AnalyticsPage, SimulationLabPage, SupportPage, AdminPage
│   │   └── utils/                   # reportGenerator.js (PDF & CSV exports)
│   ├── .env.example
│   └── package.json
├── server/                          # Express + Socket.IO backend (:5000)
│   ├── config/constants.js          # Floors (Basement, Ground, First), 36 slots/floor
│   ├── controllers/                 # auth, slot, reservation, payment, iot, analytics, history, admin, chat, support, feedback, notification, sensor
│   ├── middleware/                  # authMiddleware, deviceAuthMiddleware, turnstileMiddleware, rateLimit, errorHandler
│   ├── models/                      # User, ParkingArea, ParkingSlot, Reservation, SensorReading, IoTDevice, Anomaly, UnauthorizedAlert, ParkingOccupancyHistory, PricingConfig, KnowledgeChunk, Notification, SupportTicket, Feedback, AuditLog, PredictionResult
│   ├── private_kb/                  # Private PDF knowledge base for RAG (never served publicly)
│   ├── routes/                      # api, authRoutes, iotRoutes, chatRoutes, paymentRoutes, adminRoutes, supportRoutes, feedbackRoutes
│   ├── scripts/                     # ingestPdfs.js, seedOccupancyHistory.js
│   ├── services/                    # slotService, iotService, mlService, fastApiMlClient, ragService, pricingService, razorpayService, occupancyHistoryService, simulationService, anomalyService, recommendationService, notificationService, pdfExtractor
│   ├── tests/core.test.js           # Node built-in test runner suite
│   ├── .env.example
│   ├── package.json
│   └── server.js                    # Express + Socket.IO + schedulers entry point
├── Availability Prediction/         # Python FastAPI & ML pipeline (:8000)
│   ├── dataset/                     # UCI Parking Birmingham raw, cleaned & split CSVs
│   ├── models/                      # parking_30min.pkl, parking_60min.pkl, parking_future.pkl
│   ├── notebooks/                   # 01_data_understanding .. 05_model_training
│   ├── reports/                     # Evaluation metrics CSV, metadata JSON, heatmap JSON, graphs
│   ├── src/                         # features.py, train.py, train_future.py, predict.py
│   ├── tests/                       # test_api.py, test_predict.py
│   ├── app.py                       # FastAPI service
│   ├── demo_dashboard.py            # Optional standalone Streamlit dashboard
│   └── requirements.txt
├── hardware/
│   ├── esp32_smartpark/             # esp32_smartpark.ino firmware
│   └── ESP32_SETUP_GUIDE.md         # Wiring diagram, 5V->3.3V divider safety & GPIO map
├── OCCUPANCY_HISTORY.md             # 15-minute occupancy history module docs
├── REPORTING_MODULE.md              # PDF/CSV reporting module docs
├── package.json                     # Root concurrently scripts
├── setup.bat                        # Windows one-step dependency & .venv setup
├── start.bat                        # Launch FastAPI (:8000), Express (:5000), React (:5173)
└── stop.bat                         # Stop all PARKNOVA service windows
```

---

## Prerequisites & Quick Start (Windows)

### Prerequisites
- **Node.js** 18+
- **Python** 3.12
- **MongoDB** 6+ (local instance or Atlas URI)

### 1. Setup
Run the setup script from the repository root:
```powershell
setup.bat
```
This installs root, `server/`, and `client/` npm packages, creates `Availability Prediction\.venv`, installs Python dependencies from `Availability Prediction\requirements.txt`, and copies `server\.env.example` to `server\.env` (if missing).

### 2. Configure Environment
Edit `server\.env` (and optionally `client\.env` from `client\.env.example`) with your `MONGODB_URI`, `JWT_SECRET`, and optional integration keys (see [Environment Variables](#environment-variables)).

> On startup, `server/server.js` automatically seeds the admin account (`seedAdminUser`) and all `108` parking slots across `Basement`, `Ground`, and `First` floors (`seedSlots`) idempotently.

### 3. Optional Data Seeding & KB Ingestion
- **Seed 30 days of simulated 15-minute occupancy history (`8,643` records):**
  ```powershell
  node server\scripts\seedOccupancyHistory.js
  ```
- **Ingest private PDFs into MongoDB for the AI Chatbot:**
  ```powershell
  npm --prefix server run ingest:kb
  ```

### 4. Start All Services
```powershell
start.bat
```
- **React Frontend:** `http://localhost:5173`
- **Express Backend:** `http://localhost:5000`
- **FastAPI ML Docs:** `http://127.0.0.1:8000/docs`

Stop all services anytime with:
```powershell
stop.bat
```

### Optional: Standalone Streamlit ML Dashboard
```powershell
& "Availability Prediction\.venv\Scripts\streamlit.exe" run "Availability Prediction\demo_dashboard.py"
```

---

## Environment Variables

### Backend (`server/.env`)
| Variable | Description | Example / Default |
| :--- | :--- | :--- |
| `PORT` | Express server port | `5000` |
| `MONGODB_URI` | MongoDB connection string | `mongodb://127.0.0.1:27017/smartpark` |
| `JWT_SECRET` | Secret for signing JWT tokens (required) | `replace-with-a-long-random-secret` |
| `CLIENT_URL` | Allowed CORS origin for React + Socket.IO | `http://localhost:5173` |
| `ML_API_URL` | FastAPI ML service base URL | `http://127.0.0.1:8000` |
| `IOT_DEVICE_KEY` | Shared API key for ESP32 devices | `replace-with-a-strong-esp32-device-key` |
| `IOT_STALE_MS` | Threshold before marking an IoT device stale | `90000` |
| `ADMIN_EMAIL` | Seeded admin login email | `adminlogin@smartpark.com` |
| `ADMIN_PASSWORD` | Seeded admin password | `Admin@123xyz` |
| `ADMIN_NAME` | Seeded admin display name | `SmartPark Admin` |
| `GEMINI_API_KEY` | Google Gemini key for RAG embeddings & answers | *(optional)* |
| `RAZORPAY_KEY_ID` | Razorpay Key ID for checkout | *(optional)* |
| `RAZORPAY_KEY_SECRET` | Razorpay Key Secret for HMAC verification | *(optional)* |
| `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile secret for auth routes | *(optional)* |

### Frontend (`client/.env`)
| Variable | Description | Default |
| :--- | :--- | :--- |
| `VITE_API_URL` | Express API base URL | `http://localhost:5000/api` |
| `VITE_TURNSTILE_SITE_KEY` | Cloudflare Turnstile public site key | *(optional)* |

---

## API & Real-Time Events Reference

### Express REST Route Groups (`:5000`)
- `GET /api/health` — Backend health check
- `/api/auth` — `POST /register`, `POST /login` (Turnstile-protected when configured), `GET /me`
- `/api` — Slots, areas, recommendations, pricing config, reservations, occupancy history, ML predictions/heatmaps, simulation, anomalies, notifications
- `/api/payments` — `GET /config`, `POST /create-order`, `POST /verify-and-book`
- `/api/iot` — Device endpoints (`POST /sensor-data`, `POST /device-heartbeat`) & Admin endpoints (`GET /device-status`, `GET /slot-status`, `POST /devices/register`, alert/anomaly resolution)
- `/api/chat` — `POST /ask` (Authenticated RAG assistant)
- `/api/support` & `/api/feedback` — User support tickets and feedback
- `/api/admin` — Admin overview, pricing management, area/slot CRUD, CSV export, audit logs, ticket & feedback management

### FastAPI ML Endpoints (`:8000`)
- `GET /health` — Service and model load status
- `POST /predict` — 30-minute and 60-minute occupancy predictions
- `POST /predict-future` — Arrival/departure window occupancy forecast
- `POST /predict-heatmap-week` — 7×24 AI-predicted weekly demand heatmap
- `GET /heatmap` — 7×24 historical demand heatmap
- `GET /peak-hours` — Historical peak parking hours
- `GET /model-info` — Model metadata, evaluation metrics (`MAE`, `RMSE`, `R²`), and limitations

### Socket.IO Events
- `connection_ack` — Sent on client connection
- `slot_status_changed` — Broadcast on IoT or reservation slot state changes
- `sensor_reading` — Live ultrasonic distance & occupancy reading
- `device_status_changed` — ESP32 online/degraded/offline updates
- `anomaly_detected` — Invalid sensor reading or behavioral anomaly
- `unauthorized_parking_alert` — Vehicle detected in an unreserved bay
- `parking:update` — Broadcast when Simulation Lab modifies floor/slot states

---

## Testing & Verification

- **Express Backend Tests:**
  ```powershell
  npm --prefix server test
  ```
- **Python ML & FastAPI Tests:**
  ```powershell
  & "Availability Prediction\.venv\Scripts\pytest.exe" "Availability Prediction\tests" -q
  ```
- **React Production Build:**
  ```powershell
  npm --prefix client run build
  ```

### ML Model Test Set Performance
Trained on UCI Parking Birmingham (`35,116` cleaned records):

| Model | Horizon | MAE | RMSE | R² |
| :--- | :--- | :---: | :---: | :---: |
| Random Forest (`parking_30min.pkl`) | 30 min | `0.02218` | `0.03364` | `0.98247` |
| Random Forest (`parking_60min.pkl`) | 60 min | `0.03931` | `0.06051` | `0.94226` |
| Random Forest (`parking_future.pkl`) | Future window | `0.19895` | `0.23623` | `0.19597` |

---

## Current Limitations

- **ML Operating Hours:** The Random Forest models were trained on the UCI Parking Birmingham dataset (Oct–Dec 2016, hours `07:00–16:59`); predictions outside `07:00–16:59` are flagged as unsupported.
- **Floor-Wise ML Scaling:** ML occupancy estimates scale general lot patterns to `36` slots per floor (`108` total) while differentiating floors using live MongoDB slot and reservation counts.
- **Hardware Mapping:** The default ESP32 firmware (`esp32_smartpark.ino`) monitors 4 basement bays (`B-01`–`B-04`); additional bays require registering additional ESP32 nodes or updating `assignedSlots`.
