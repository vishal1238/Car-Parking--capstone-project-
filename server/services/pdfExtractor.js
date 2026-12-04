import zlib from "node:zlib";

function decodePdfLiteral(raw) {
  return raw
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, " ")
    .replace(/\\t/g, " ")
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/\\\\/g, "\\");
}

function hexToUtf16String(hex) {
  const clean = hex.replace(/\s+/g, "");
  if (clean.length === 4) {
    return String.fromCharCode(parseInt(clean, 16));
  }
  let out = "";
  for (let i = 0; i + 3 < clean.length; i += 4) {
    out += String.fromCharCode(parseInt(clean.slice(i, i + 4), 16));
  }
  return out || String.fromCharCode(parseInt(clean, 16) || 32);
}

function parseCMap(cmapText) {
  const map = new Map();
  let codeByteLen = 1;

  const rangeMatch = /begincodespacerange\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/.exec(
    cmapText
  );
  if (rangeMatch) {
    codeByteLen = Math.max(1, Math.floor(rangeMatch[1].length / 2));
  }

  const bfcharBlocks = cmapText.matchAll(/beginbfchar([\s\S]*?)endbfchar/g);
  for (const block of bfcharBlocks) {
    const pairs = block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g);
    for (const pair of pairs) {
      map.set(parseInt(pair[1], 16), hexToUtf16String(pair[2]));
    }
  }

  const bfrangeBlocks = cmapText.matchAll(/beginbfrange([\s\S]*?)endbfrange/g);
  for (const block of bfrangeBlocks) {
    const ranges = block[1].matchAll(
      /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g
    );
    for (const r of ranges) {
      const start = parseInt(r[1], 16);
      const end = parseInt(r[2], 16);
      let dst = parseInt(r[3], 16);
      for (let code = start; code <= end; code++) {
        map.set(code, String.fromCharCode(dst++));
      }
    }
  }

  return { map, codeHexLen: codeByteLen * 2 };
}

function decodeHexWithCMap(hex, cmap) {
  const clean = hex.replace(/\s+/g, "");
  if (!clean) return "";

  const step = cmap?.codeHexLen || 2;
  let out = "";
  for (let i = 0; i + step <= clean.length; i += step) {
    const code = parseInt(clean.slice(i, i + step), 16);
    if (cmap?.map?.has(code)) {
      out += cmap.map.get(code);
    } else if (code >= 32 && code <= 126) {
      out += String.fromCharCode(code);
    }
  }
  return out;
}

function buildFontCMapIndex(rawPdf) {
  const objStreamText = new Map();
  const objDicts = new Map();

  const objRegex = /(\d+)\s+0\s+obj\b([\s\S]*?)endobj/g;
  for (const match of rawPdf.matchAll(objRegex)) {
    const objId = match[1];
    const body = match[2];
    objDicts.set(objId, body);

    const streamMatch = /stream\r?\n([\s\S]*?)\r?\n?endstream/.exec(body);
    if (streamMatch) {
      const streamBytes = Buffer.from(streamMatch[1], "latin1");
      try {
        objStreamText.set(objId, zlib.inflateSync(streamBytes).toString("latin1"));
      } catch {
        objStreamText.set(objId, streamBytes.toString("latin1"));
      }
    }
  }

  const cmapsByObjId = new Map();
  for (const [objId, text] of objStreamText.entries()) {
    if (text.includes("begincmap")) {
      cmapsByObjId.set(objId, parseCMap(text));
    }
  }

  // Map font resource names (e.g. "F4") to their ToUnicode CMap
  const fontNameToCMap = new Map();
  for (const body of objDicts.values()) {
    const fontRefs = body.matchAll(/\/(F[A-Za-z0-9_]+)\s+(\d+)\s+0\s+R/g);
    for (const ref of fontRefs) {
      const fontName = ref[1];
      const fontObjId = ref[2];
      const fontDict = objDicts.get(fontObjId) || "";
      const toUnicodeMatch = /\/ToUnicode\s+(\d+)\s+0\s+R/.exec(fontDict);
      if (toUnicodeMatch && cmapsByObjId.has(toUnicodeMatch[1])) {
        fontNameToCMap.set(fontName, cmapsByObjId.get(toUnicodeMatch[1]));
      }
    }
  }

  return { objStreamText, fontNameToCMap };
}

function extractTextFromContentStream(streamText, fontNameToCMap) {
  const parts = [];
  let activeFont = null;

  const tokenRegex =
    /\/(F[A-Za-z0-9_]+)\s+[\d.]+\s+Tf|([-\d.]+)\s+([-\d.]+)\s+Td|\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj|<([0-9a-fA-F\s]+)>\s*Tj|\[(.*?)\]\s*TJ|\bT\*\b/gs;

  for (const m of streamText.matchAll(tokenRegex)) {
    if (m[1]) {
      activeFont = m[1];
    } else if (m[2] !== undefined && m[3] !== undefined) {
      const dy = parseFloat(m[3]);
      if (Math.abs(dy) > 0.5) parts.push(" ");
    } else if (m[0] === "T*") {
      parts.push(" ");
    } else if (m[4] !== undefined) {
      parts.push(decodePdfLiteral(m[4]));
    } else if (m[5] !== undefined) {
      const cmap = activeFont ? fontNameToCMap.get(activeFont) : null;
      parts.push(decodeHexWithCMap(m[5], cmap));
    } else if (m[6] !== undefined) {
      const cmap = activeFont ? fontNameToCMap.get(activeFont) : null;
      const items = m[6].matchAll(
        /\(([^()\\]*(?:\\.[^()\\]*)*)\)|<([0-9a-fA-F\s]+)>/g
      );
      const line = [];
      for (const item of items) {
        if (item[1] !== undefined) line.push(decodePdfLiteral(item[1]));
        else if (item[2] !== undefined) line.push(decodeHexWithCMap(item[2], cmap));
      }
      if (line.length) parts.push(line.join(""));
    }
  }

  return parts.join("").replace(/\s+/g, " ").trim();
}

/**
 * Pure-Node PDF text extractor supporting uncompressed streams, FlateDecode
 * streams, literal strings, and Type0/CIDFont ToUnicode CMaps.
 * Returns an array of { pageNumber, text } objects.
 */
export function extractPagesFromPdfBuffer(buffer) {
  const raw = buffer.toString("latin1");
  const { objStreamText, fontNameToCMap } = buildFontCMapIndex(raw);
  const pages = [];
  let pageNum = 1;

  for (const decoded of objStreamText.values()) {
    if (decoded.includes("BT") && (decoded.includes("Tj") || decoded.includes("TJ"))) {
      const text = extractTextFromContentStream(decoded, fontNameToCMap);
      if (text.length > 10) {
        pages.push({ pageNumber: pageNum++, text });
      }
    }
  }

  // Fallback for simple uncompressed PDFs without BT/ET stream wrappers
  if (!pages.length) {
    const fallback = extractTextFromContentStream(raw, fontNameToCMap);
    if (fallback.length > 10) {
      pages.push({ pageNumber: 1, text: fallback });
    }
  }

  return pages;
}
