import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import KnowledgeChunk from "../models/KnowledgeChunk.js";
import { extractPagesFromPdfBuffer } from "../services/pdfExtractor.js";
import { chunkText, generateEmbedding, tokenize } from "../services/ragService.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PRIVATE_KB_DIR = path.resolve(__dirname, "../private_kb");

async function ingest() {
  await mongoose.connect(
    process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/smartpark"
  );

  const entries = await fs.readdir(PRIVATE_KB_DIR, { withFileTypes: true });
  const pdfFiles = entries
    .filter((e) => e.isFile() && e.name.toLowerCase().endsWith(".pdf"))
    .map((e) => e.name);

  if (!pdfFiles.length) {
    console.log(`No PDF files found in ${PRIVATE_KB_DIR}.`);
    await mongoose.disconnect();
    return;
  }

  let totalChunks = 0;

  for (const filename of pdfFiles) {
    const filePath = path.join(PRIVATE_KB_DIR, filename);
    const buffer = await fs.readFile(filePath);
    const docId = crypto.createHash("sha256").update(filename).digest("hex").slice(0, 16);
    const pages = extractPagesFromPdfBuffer(buffer);

    await KnowledgeChunk.deleteMany({ docId });

    let chunkIndex = 0;
    for (const page of pages) {
      const pieces = chunkText(page.text);
      for (const content of pieces) {
        const embedding = await generateEmbedding(content);
        await KnowledgeChunk.create({
          docId,
          docName: filename,
          pageNumber: page.pageNumber,
          chunkIndex: chunkIndex++,
          content,
          embedding,
          tokens: tokenize(content)
        });
        totalChunks++;
      }
    }

    console.log(`Indexed ${filename}: ${pages.length} page(s), ${chunkIndex} chunk(s).`);
  }

  console.log(`Ingestion complete. Total chunks stored: ${totalChunks}`);
  await mongoose.disconnect();
}

ingest().catch((err) => {
  console.error("PDF ingestion failed:", err);
  process.exit(1);
});
