import KnowledgeChunk from "../models/KnowledgeChunk.js";
import ParkingSlot from "../models/ParkingSlot.js";
import Reservation from "../models/Reservation.js";
import { FLOORS } from "../config/constants.js";

const STOP_WORDS = new Set([
  "a", "about", "an", "and", "are", "as", "at", "be", "by", "can", "do",
  "for", "from", "how", "i", "in", "is", "it", "me", "my", "of", "on",
  "or", "our", "please", "tell", "the", "this", "to", "what", "when",
  "where", "which", "who", "with", "you", "your"
]);

export function tokenize(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w));
}

export function chunkText(text, chunkSize = 700, overlap = 120) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const chunks = [];
  let start = 0;

  while (start < clean.length) {
    const end = Math.min(clean.length, start + chunkSize);
    chunks.push(clean.slice(start, end).trim());
    if (end === clean.length) break;
    start = Math.max(0, end - overlap);
  }
  return chunks;
}

export async function generateEmbedding(text) {
  if (process.env.GEMINI_API_KEY) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${process.env.GEMINI_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: { parts: [{ text }] }
        })
      }
    );
    if (res.ok) {
      const json = await res.json();
      return json.embedding?.values || [];
    }
  }

  return [];
}

function vectorCosine(a, b) {
  if (!a?.length || !b?.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return normA && normB ? dot / (Math.sqrt(normA) * Math.sqrt(normB)) : 0;
}

function tokenCosine(tokensA, tokensB) {
  if (!tokensA.length || !tokensB.length) return 0;
  const freqA = new Map();
  const freqB = new Map();
  for (const t of tokensA) freqA.set(t, (freqA.get(t) || 0) + 1);
  for (const t of tokensB) freqB.set(t, (freqB.get(t) || 0) + 1);

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const v of freqA.values()) normA += v * v;
  for (const v of freqB.values()) normB += v * v;
  for (const [k, v] of freqA.entries()) {
    if (freqB.has(k)) dot += v * freqB.get(k);
  }
  return normA && normB ? dot / (Math.sqrt(normA) * Math.sqrt(normB)) : 0;
}

async function callLlmWithContext(question, contextText, history = []) {
  const systemPrompt =
    "You are SmartPark AI Assistant. Answer the user's question concisely using ONLY the provided context. Never mention internal PDF filenames, file paths, or storage details. If the context does not contain the answer, say you do not have that information.";

  if (process.env.GEMINI_API_KEY) {
    const historyText = history
      .slice(-4)
      .map((m) => `${m.role === "assistant" ? "Assistant" : "User"}: ${String(m.text || "").slice(0, 500)}`)
      .join("\n");

    const prompt = [
      systemPrompt,
      `Context:\n${contextText}`,
      historyText ? `Recent conversation:\n${historyText}` : "",
      `Question: ${question}`
    ]
      .filter(Boolean)
      .join("\n\n");

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }]
        })
      }
    );
    if (res.ok) {
      const json = await res.json();
      const reply = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (reply) return reply;
    }
  }

  return null;
}

function isGreeting(question) {
  return /^(hi|hello|hey|good morning|good afternoon|good evening|greetings)[!.\s]*$/i.test(
    question.trim()
  );
}

function isLiveAvailabilityQuestion(question) {
  const q = question.toLowerCase();
  const hasParkingNoun = /(slot|slots|spot|spots|bay|bays|parking|space|spaces)/.test(q);
  const hasAvailabilityIntent = /(free|available|open|empty|right now|currently|suggest|recommend|which slot|any slot|bookable)/.test(q);
  return hasParkingNoun && hasAvailabilityIntent;
}

function isSupportProblemQuestion(question) {
  const q = question.toLowerCase();
  return /(problem|issue|stuck|complaint|help with my booking|support|contact admin|ticket|refund issue)/.test(q);
}

async function queryLiveBookableSlots(question) {
  const now = new Date();
  const oneHourLater = new Date(now.getTime() + 60 * 60_000);
  const wantsEV = /\bev\b|electric|charging/.test(question.toLowerCase());

  const [slots, activeReservations] = await Promise.all([
    ParkingSlot.find({
      floor: { $in: FLOORS },
      status: { $in: wantsEV ? ["available", "ev_charging"] : ["available"] },
      ...(wantsEV ? { isEV: true } : {})
    })
      .sort({ distance_from_entrance: 1 })
      .lean(),
    Reservation.find({
      status: "active",
      start_time: { $lt: oneHourLater },
      end_time: { $gt: now }
    })
      .select("slot_id")
      .lean()
  ]);

  const reservedIds = new Set(activeReservations.map((r) => r.slot_id));
  const bookable = slots
    .filter((s) => !reservedIds.has(s.slot_id))
    .slice(0, 6)
    .map((s) => ({
      slot_id: s.slot_id,
      floor: s.floor,
      location: s.location,
      distance_from_entrance: s.distance_from_entrance,
      vehicleType: s.vehicleType || "car",
      isEV: Boolean(s.isEV)
    }));

  if (!bookable.length) {
    return {
      mode: "live_slots",
      answer:
        "There are no bookable parking slots available right now. All bays are currently occupied, reserved, offline, or under maintenance.",
      bookableSlots: []
    };
  }

  const summaryList = bookable
    .map(
      (s) =>
        `${s.slot_id} (${s.location}, ${s.distance_from_entrance}m from entrance, ${s.vehicleType})`
    )
    .join("; ");

  return {
    mode: "live_slots",
    answer: `I found ${bookable.length} currently available parking slot${bookable.length === 1 ? "" : "s"}: ${summaryList}. Would you like to reserve one?`,
    bookableSlots: bookable
  };
}

export async function answerUserQuestion(question, history = []) {
  const cleanQuestion = String(question || "").trim();
  if (!cleanQuestion) {
    return { mode: "fallback", answer: "Please enter a question." };
  }

  if (isGreeting(cleanQuestion)) {
    return {
      mode: "greeting",
      answer:
        "Hello! I am your SmartPark AI Assistant. Ask me about live parking availability, how to reserve a slot, pricing, cancellation rules, or support."
    };
  }

  // 1. Live database check (never uses PDFs/vector search)
  if (isLiveAvailabilityQuestion(cleanQuestion)) {
    return queryLiveBookableSlots(cleanQuestion);
  }

  // 2. Booking support redirect
  if (isSupportProblemQuestion(cleanQuestion)) {
    return {
      mode: "support_redirect",
      answer:
        "If you are experiencing an issue with a booking, you can submit a support query directly to an administrator from the Support section in your dashboard. They will review your message and reply there.",
      action: { label: "Open Support Center", path: "/support" }
    };
  }

  // 3. Private RAG knowledge retrieval
  const chunks = await KnowledgeChunk.find().lean();
  if (!chunks.length) {
    return {
      mode: "fallback",
      answer:
        "Our knowledge base has not been indexed yet. You can still ask me about live parking slot availability or visit the Support section for help."
    };
  }

  const queryTokens = tokenize(cleanQuestion);
  const queryBigrams = [];
  for (let i = 0; i + 1 < queryTokens.length; i++) {
    queryBigrams.push(queryTokens[i] + queryTokens[i + 1]);
  }
  const queryEmbedding = await generateEmbedding(cleanQuestion);

  const scored = chunks
    .map((chunk) => {
      const vecScore =
        queryEmbedding.length && chunk.embedding?.length
          ? vectorCosine(queryEmbedding, chunk.embedding)
          : 0;

      const chunkTokens = chunk.tokens || [];
      const chunkTokenSet = new Set(chunkTokens);
      for (let i = 0; i + 1 < chunkTokens.length; i++) {
        chunkTokenSet.add(chunkTokens[i] + chunkTokens[i + 1]);
      }

      const allQueryTerms = [...queryTokens, ...queryBigrams];
      const matchedCount = allQueryTerms.filter((t) => chunkTokenSet.has(t)).length;
      const coverage = queryTokens.length
        ? Math.min(1, matchedCount / queryTokens.length)
        : 0;
      const tokScore = tokenCosine(queryTokens, chunkTokens);
      const lexicalScore = coverage * 0.65 + tokScore * 0.35;

      const score = vecScore > 0 ? vecScore * 0.7 + lexicalScore * 0.3 : lexicalScore;
      return { content: chunk.content, score, matchedCount };
    })
    .filter((item) => item.score >= 0.08 || item.matchedCount >= 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  if (!scored.length) {
    return {
      mode: "fallback",
      answer:
        "I could not find an answer to that in our SmartPark documentation. You can ask me about live available parking slots, reservations, pricing, or submit a support query to our team."
    };
  }

  const contextText = scored.map((c) => c.content).join("\n\n");
  const llmAnswer = await callLlmWithContext(cleanQuestion, contextText, history);

  return {
    mode: "rag",
    answer: llmAnswer || scored[0].content
  };
}
