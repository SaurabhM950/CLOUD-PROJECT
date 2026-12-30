import { createRequire } from 'node:module';
import { SYSTEM_CONFIG } from '../config/systemConfig.js';

const require = createRequire(import.meta.url);

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'your', 'will', 'have',
  'are', 'was', 'were', 'been', 'being', 'into', 'about', 'which', 'their',
  'there', 'would', 'could', 'should', 'what', 'when', 'where', 'while', 'also',
  'more', 'some', 'such', 'only', 'over', 'after', 'before', 'between', 'under',
  'each', 'other', 'than', 'then', 'them', 'they', 'here', 'just', 'like',
  'make', 'used', 'using', 'must', 'file', 'page', 'document', 'pdf', 'http',
  'https', 'www', 'com', 'org', 'all', 'any', 'can', 'not', 'but', 'you', 'our',
]);

async function extractPdfText(buffer) {
  try {
    // Load internal module to avoid pdf-parse's debug entry file side-effect in Node ESM
    const pdfParse = require('pdf-parse/lib/pdf-parse.js');
    const parsed = await pdfParse(buffer);
    return (parsed.text || '').replace(/\s+/g, ' ').trim();
  } catch (err) {
    console.warn('PDF text extraction warning:', err.message);
    return '';
  }
}

function extractTopTags(text, maxTags = 5) {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w) && !/^\d+$/.test(w));

  const counts = new Map();
  for (const w of words) {
    counts.set(w, (counts.get(w) || 0) + 1);
  }

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxTags)
    .map(([word]) => word);
}

function buildLocalSummary(text) {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 25);
  if (sentences.length === 0) {
    return text.slice(0, 260) + (text.length > 260 ? '...' : '');
  }
  const picked = sentences.slice(0, 2).join(' ');
  return picked.length > 320 ? `${picked.slice(0, 317)}...` : picked;
}

/**
 * Generates automatic tags and a short summary for an uploaded PDF.
 * Uses the free Hugging Face Inference API when HF_API_TOKEN is configured;
 * otherwise falls back transparently to deterministic local extractive summarization.
 */
export async function summarizePdfBuffer(buffer, filename = 'document.pdf') {
  const fullText = await extractPdfText(buffer);
  if (!fullText || fullText.length < 20) {
    return {
      summary: `PDF "${filename}" uploaded. No selectable text was found (it may be a scanned image PDF).`,
      tags: ['pdf', 'scanned'],
      source: 'local-extractive',
    };
  }

  const snippet = fullText.slice(0, SYSTEM_CONFIG.MAX_PDF_TEXT_CHARS_FOR_AI);
  const tags = extractTopTags(snippet, 5);
  const hfToken = process.env.HF_API_TOKEN;
  const hfModel = process.env.HF_SUMMARY_MODEL || 'facebook/bart-large-cnn';

  if (hfToken) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), SYSTEM_CONFIG.AI_REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(`https://api-inference.huggingface.co/models/${hfModel}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${hfToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          inputs: snippet,
          parameters: { max_length: 90, min_length: 25, do_sample: false },
        }),
        signal: controller.signal,
      });

      if (response.ok) {
        const payload = await response.json();
        const summaryText = Array.isArray(payload) ? payload[0]?.summary_text : payload?.summary_text;
        if (summaryText) {
          return {
            summary: summaryText.trim(),
            tags: tags.length > 0 ? tags : ['pdf', 'summary'],
            source: 'huggingface',
          };
        }
      }
    } catch (err) {
      console.warn('Hugging Face API unavailable, using local extractive summary:', err.message);
    } finally {
      clearTimeout(timeout);
    }
  }

  return {
    summary: buildLocalSummary(snippet),
    tags: tags.length > 0 ? tags : ['pdf'],
    source: 'local-extractive',
  };
}
