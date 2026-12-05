import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { calculatePrice } from "../services/pricingService.js";
import { verifyRazorpaySignature } from "../services/razorpayService.js";
import {
  generateBookingCode,
  isValidSlotId,
  normalizeSlotId
} from "../services/slotService.js";
import { hashDeviceKey } from "../middleware/deviceAuthMiddleware.js";
import { requireRole } from "../middleware/authMiddleware.js";
import { createRateLimiter } from "../middleware/rateLimit.js";
import { verifyTurnstileToken } from "../middleware/turnstileMiddleware.js";
import { extractPagesFromPdfBuffer } from "../services/pdfExtractor.js";
import { chunkText, tokenize } from "../services/ragService.js";

test("slot ID validation and normalization", () => {
  assert.equal(isValidSlotId("b-01"), true);
  assert.equal(isValidSlotId("G-36"), true);
  assert.equal(isValidSlotId("VIP-01"), true);
  assert.equal(isValidSlotId("INVALID"), false);
  assert.equal(isValidSlotId("B-1"), false);
  assert.equal(normalizeSlotId(" b-09 "), "B-09");
});

test("booking code format is unique and structured", () => {
  const code1 = generateBookingCode();
  const code2 = generateBookingCode();
  assert.match(code1, /^SP-\d{8}-[A-F0-9]{4}$/);
  assert.notEqual(code1, code2);
});

test("dynamic pricing calculates base, peak, weekend, and EV fees", () => {
  const config = {
    currency: "INR",
    baseRatePerHour: 40,
    vehicleMultipliers: { car: 1, motorcycle: 0.5, van: 1.5 },
    peakHours: [{ startHour: 9, endHour: 11 }],
    peakMultiplier: 1.5,
    weekendMultiplier: 1.25,
    evFlatFee: 50
  };

  // Saturday 09:30 -> 11:30 (2 hours, peak + weekend + EV + car)
  const start = new Date(2026, 11, 5, 9, 30, 0);
  const end = new Date(2026, 11, 5, 11, 30, 0);

  const quote = calculatePrice({
    startTime: start,
    endTime: end,
    vehicleType: "car",
    needsEV: true,
    config
  });

  // Base = 40 * 2 * 1 = 80; Peak = 80 * 0.5 = 40; Weekend = 80 * 0.25 = 20; EV = 50 -> 190
  assert.equal(quote.totalAmount, 190);
  assert.equal(quote.isPeak, true);
  assert.equal(quote.isWeekend, true);
  assert.equal(quote.evFee, 50);
  assert.equal(quote.breakdown.length, 4);
});

test("device key hashing is deterministic SHA-256", () => {
  const hash1 = hashDeviceKey("secret-key");
  const hash2 = hashDeviceKey("secret-key");
  assert.equal(hash1, hash2);
  assert.equal(hash1.length, 64);
});

test("rate limiter blocks requests over threshold", () => {
  const limiter = createRateLimiter({ windowMs: 60_000, max: 2 });
  let statusCode = 200;
  let nextCount = 0;

  const req = { ip: "127.0.0.1", headers: {} };
  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json() {
      return this;
    }
  };
  const next = () => {
    nextCount += 1;
  };

  limiter(req, res, next);
  limiter(req, res, next);
  limiter(req, res, next);

  assert.equal(nextCount, 2);
  assert.equal(statusCode, 429);
});

test("requireRole blocks non-admin users and allows admin", () => {
  const guard = requireRole("admin");
  let statusCode = 200;
  let passed = false;

  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json() {
      return this;
    }
  };

  guard({ user: { role: "user" } }, res, () => {
    passed = true;
  });
  assert.equal(passed, false);
  assert.equal(statusCode, 403);

  guard({ user: { role: "admin" } }, res, () => {
    passed = true;
  });
  assert.equal(passed, true);
});

test("PDF text extraction, chunking, and tokenization", () => {
  const samplePdf = Buffer.from(
    "%PDF-1.4\n1 0 obj\n<< /Length 52 >>\nstream\nBT /F1 12 Tf (SmartPark allows advance slot booking) Tj ET\nendstream\nendobj\n%%EOF",
    "latin1"
  );
  const pages = extractPagesFromPdfBuffer(samplePdf);
  assert.equal(pages.length, 1);
  assert.match(pages[0].text, /SmartPark allows advance slot booking/);

  const chunks = chunkText("a ".repeat(400) + "parking reservation rules", 200, 40);
  assert.ok(chunks.length >= 2);
  const tokens = tokenize("How do I reserve a parking slot?");
  assert.ok(tokens.includes("reserve"));
  assert.ok(tokens.includes("parking"));
});

test("Razorpay HMAC signature verification", () => {
  const secret = "demo_rzp_secret";
  const orderId = "order_test_123";
  const paymentId = "pay_test_456";
  const validSig = crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");

  assert.equal(
    verifyRazorpaySignature({ orderId, paymentId, signature: validSig, secret }),
    true
  );
  assert.equal(
    verifyRazorpaySignature({ orderId, paymentId, signature: "tampered", secret }),
    false
  );
});

test("Turnstile middleware rejects missing token when secret is configured", async () => {
  const prevSecret = process.env.TURNSTILE_SECRET_KEY;
  process.env.TURNSTILE_SECRET_KEY = "test_secret_key";
  let statusCode = 200;
  let calledNext = false;

  await verifyTurnstileToken(
    { body: {}, ip: "127.0.0.1" },
    {
      status(code) {
        statusCode = code;
        return this;
      },
      json() {
        return this;
      }
    },
    () => {
      calledNext = true;
    }
  );

  process.env.TURNSTILE_SECRET_KEY = prevSecret ?? "";
  assert.equal(calledNext, false);
  assert.equal(statusCode, 400);
});

test("PDF text extraction decodes ASCII85 + FlateDecode streams", () => {
  const content = "BT /F1 12 Tf (Park Nova) Tj T* (guidelines) Tj ET";
  const deflated = zlib.deflateSync(Buffer.from(content, "latin1"));
  let ascii85 = "";
  for (let i = 0; i < deflated.length; i += 4) {
    const chunk = deflated.subarray(i, i + 4);
    const pad = 4 - chunk.length;
    let val = 0;
    for (let j = 0; j < 4; j++) {
      val = val * 256 + (j < chunk.length ? chunk[j] : 0);
    }
    const chars = [];
    for (let j = 4; j >= 0; j--) {
      chars[j] = String.fromCharCode((val % 85) + 33);
      val = Math.floor(val / 85);
    }
    ascii85 += chars.slice(0, 5 - pad).join("");
  }
  const pdf = Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Filter [ /ASCII85Decode /FlateDecode ] /Length ${ascii85.length + 2} >>\nstream\n${ascii85}~>\nendstream\nendobj\n%%EOF`,
    "latin1"
  );
  const pages = extractPagesFromPdfBuffer(pdf);
  assert.equal(pages.length, 1);
  assert.equal(pages[0].text, "Park Nova guidelines");
});
