import mongoose from "mongoose";

const knowledgeChunkSchema = new mongoose.Schema(
  {
    docId: { type: String, required: true, index: true },
    docName: { type: String, required: true },
    pageNumber: { type: Number, required: true, min: 1 },
    chunkIndex: { type: Number, required: true, min: 0 },
    content: { type: String, required: true },
    embedding: { type: [Number], default: [] },
    tokens: { type: [String], default: [] }
  },
  { timestamps: true }
);

export default mongoose.model("KnowledgeChunk", knowledgeChunkSchema);
