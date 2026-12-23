/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';

// AI helpers for technician WhatsApp reports (used by whatsapp-intake.js).
//
//   downloadMedia()  fetches a Twilio voice note (Twilio media needs account auth)
//   transcribe()     speech to text via the OpenAI transcription API
//   analyse()        Claude reads the report plus the unit's details and past
//                    breakdowns, and returns likely causes, checks, a safety flag
//                    and a reply for the technician in the language they used
//   findVideos()     YouTube search link, plus real video results when
//                    YOUTUBE_API_KEY is set
//   safetyScan()     fixed keyword check that runs whatever the model says
//
// Environment variables (all optional, and nothing is hardcoded):
//   OPENAI_API_KEY        needed for voice-note transcription
//   ANTHROPIC_API_KEY     needed for the analysis (same key as the panel photo tool)
//   YOUTUBE_API_KEY       optional; without it the video step gives a search link
//   WHATSAPP_STT_MODEL    optional; default gpt-4o-transcribe
//
// Every function degrades to { ok: false, message } when a key is missing, so the
// report still reaches the inbox and staff can work from the typed text.

const Anthropic = require('@anthropic-ai/sdk');

const MODEL = 'claude-sonnet-4-6';
const STT_MODEL = process.env.WHATSAPP_STT_MODEL || 'gpt-4o-transcribe';
const CATEGORIES = ['Electrical', 'Mechanical', 'Fuel', 'Cooling', 'Control panel', 'Other'];
const URGENCIES = ['Critical', 'High', 'Normal'];

// Words that mean danger whatever language the rest of the report is in.
// Checked in code as well as by the model, so a missed model flag can't hide them.
const SAFETY_WORDS = /\b(smoke|smoking|fire|flames?|burn(?:t|ing)?|sparks?|sparking|shock|electrocut\w*|live wire|exposed wire|gas leak|smell(?:s|ing)? of gas|fuel leak|diesel leak|leaking fuel|explosion|flood(?:ed|ing)?|short circuit)\b/i;

function safetyScan(text) {
  const hits = [];
  const re = new RegExp(SAFETY_WORDS.source, 'gi');
  let m;
  while ((m = re.exec(String(text || ''))) !== null) hits.push(m[0].toLowerCase());
  return [...new Set(hits)];
}

function normDg(x) {
  const m = String(x || '').toUpperCase().match(/DG[-\s]?(\d{1,4})/);
  return m ? 'DG-' + m[1] : '';
}

// Only Twilio hosts may be downloaded from, so the webhook can't be used to fetch arbitrary URLs.
function isTwilioHost(u) {
  try {
    const h = new URL(u).hostname;
    return h === 'twilio.com' || h.endsWith('.twilio.com') || h === 'twiliocdn.com' || h.endsWith('.twiliocdn.com');
  } catch (_) { return false; }
}

async function downloadMedia(url) {
  if (!isTwilioHost(url)) throw new Error('Voice note link is not from Twilio');
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const tok = process.env.TWILIO_AUTH_TOKEN;
  const headers = sid && tok ? { Authorization: 'Basic ' + Buffer.from(sid + ':' + tok).toString('base64') } : {};
  const r = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error('Could not download the voice note (' + r.status + ')');
  return { buffer: Buffer.from(await r.arrayBuffer()), type: r.headers.get('content-type') || '' };
}

function extFor(mime) {
  const m = String(mime || '').toLowerCase();
  if (m.includes('ogg') || m.includes('opus')) return 'ogg';
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';
  if (m.includes('mp4') || m.includes('m4a') || m.includes('aac')) return 'm4a';
  if (m.includes('wav')) return 'wav';
  if (m.includes('webm')) return 'webm';
  return 'ogg';
}

async function transcribe(buffer, mime) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return { ok: false, message: 'Voice transcription is not set up (OPENAI_API_KEY is not set)' };
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mime || 'audio/ogg' }), 'voice.' + extFor(mime));
  form.append('model', STT_MODEL);
  form.append('response_format', 'json');
  const r = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key },
    body: form,
    signal: AbortSignal.timeout(90000),
  });
  if (!r.ok) return { ok: false, message: 'Transcription failed (' + r.status + ')' };
  const j = await r.json();
  return { ok: true, text: String((j && j.text) || '').trim() };
}

const ANALYSIS_TOOL = {
  name: 'record_report_analysis',
  description: 'Record the analysis of a generator fault report sent by a technician.',
  input_schema: {
    type: 'object',
    properties: {
      dg: { type: ['string', 'null'], description: 'Generator number as DG-123 if the report names one (digits may be spoken or written as words), else null.' },
      language: { type: 'string', description: 'Language the technician used, e.g. English, Hindi, Urdu, Arabic, Malayalam.' },
      english_report: { type: 'string', description: 'The report in plain English for the office (translate if needed). One or two sentences.' },
      is_fault: { type: 'boolean', description: 'True if the report describes a fault or breakdown, false for routine news.' },
      category: { type: 'string', enum: CATEGORIES },
      urgency: { type: 'string', enum: URGENCIES, description: 'Critical = set down or on hire, High = running but at risk, Normal = routine.' },
      stop_work: { type: 'boolean', description: 'True if anyone must stop and call a supervisor now: smoke, fire, fuel or gas leak, burning smell, electric shock or exposed live parts, or anything that could cause injury.' },
      safety_note: { type: ['string', 'null'], description: 'The safety reason in English if stop_work is true, else null.' },
      fault_summary: { type: 'string', description: 'The most likely problem in one or two plain sentences.' },
      likely_causes: {
        type: 'array',
        description: 'Ranked most likely first, 2 to 4 items. Use confirmed causes from the history when they match.',
        items: {
          type: 'object',
          properties: {
            cause: { type: 'string' },
            check: { type: 'string', description: 'The simple check the technician does on site to confirm or rule it out.' },
          },
          required: ['cause', 'check'],
        },
      },
      first_steps: { type: 'array', items: { type: 'string' }, description: 'Up to 6 short first steps, in order.' },
      tools_or_parts: { type: 'array', items: { type: 'string' }, description: 'Tools or parts to bring, if any.' },
      search_query: { type: 'string', description: 'Short English search for a repair video, e.g. "Cummins 250 kVA low oil pressure shutdown fix". No generator number, no names.' },
      clarifying_question: { type: ['string', 'null'], description: 'One short question to ask the technician if the report is too unclear to act on, else null.' },
      reply_message: { type: 'string', description: 'A short message to the technician in the SAME language and script as their report (simple English if unsure). Begin with the safety instruction if stop_work is true. Then a numbered checklist of the first steps. No jargon, no promised times.' },
    },
    required: ['dg', 'language', 'english_report', 'is_fault', 'category', 'urgency', 'stop_work', 'safety_note',
      'fault_summary', 'likely_causes', 'first_steps', 'tools_or_parts', 'search_query', 'clarifying_question', 'reply_message'],
  },
};

function cleanAnalysis(r) {
  const s = (v) => (v == null ? '' : String(v)).trim();
  const arr = (a, n, max) => (Array.isArray(a) ? a : []).map((x) => s(x).slice(0, max)).filter(Boolean).slice(0, n);
  return {
    dg: normDg(r.dg),
    language: s(r.language) || 'English',
    english_report: s(r.english_report).slice(0, 600),
    is_fault: !!r.is_fault,
    category: CATEGORIES.includes(r.category) ? r.category : 'Other',
    urgency: URGENCIES.includes(r.urgency) ? r.urgency : 'Normal',
    stop_work: !!r.stop_work,
    safety_note: s(r.safety_note).slice(0, 300),
    fault_summary: s(r.fault_summary).slice(0, 400),
    likely_causes: (Array.isArray(r.likely_causes) ? r.likely_causes : [])
      .map((c) => ({ cause: s(c && c.cause).slice(0, 200), check: s(c && c.check).slice(0, 300) }))
      .filter((c) => c.cause)
      .slice(0, 4),
    first_steps: arr(r.first_steps, 6, 200),
    tools_or_parts: arr(r.tools_or_parts, 6, 120),
    search_query: s(r.search_query).slice(0, 120),
    clarifying_question: s(r.clarifying_question).slice(0, 300),
    reply_message: s(r.reply_message).slice(0, 1200),
  };
}

// unit: { dg, brand, kva, serial, location, customer } or null.
// history: [{ reportedAt, status, symptom, category, notes, cause }], most recent first.
async function analyse({ text, dg, unit, history }) {
  if (!process.env.ANTHROPIC_API_KEY) return { ok: false, message: 'AI analysis is not set up (ANTHROPIC_API_KEY is not set)' };
  const client = new Anthropic();
  const ctx = {
    generator: dg || null,
    unit: unit || null,
    past_breakdowns_on_this_unit: (history || []).slice(0, 6),
  };
  const resp = await client.messages.create({
    model: MODEL,
    max_tokens: 1400,
    tools: [ANALYSIS_TOOL],
    tool_choice: { type: 'tool', name: ANALYSIS_TOOL.name },
    messages: [{
      role: 'user',
      content: 'You are a senior diesel-generator service engineer for a rental fleet in Abu Dhabi. '
        + 'A skilled technician in the field has sent this fault report (it may be a transcript of a voice note, in any language). '
        + 'The technician knows the work well, so give a clear second opinion and a checklist, not a lecture. '
        + 'Use the unit details and past breakdowns below. A non-empty "cause" in a past breakdown is the cause confirmed on site when it was closed, so it is strong evidence when it matches. '
        + 'Do not invent facts, fault codes or readings that are not in the report. If the report is too unclear, ask one question. '
        + 'Never tell anyone to work inside a live electrical panel; for electrical danger say to stop and call a qualified electrician.\n\n'
        + 'CONTEXT (JSON):\n' + JSON.stringify(ctx) + '\n\n'
        + 'REPORT:\n' + String(text || '(empty)') + '\n\n'
        + 'Record everything with the ' + ANALYSIS_TOOL.name + ' tool.',
    }],
  });
  const block = (resp.content || []).find((b) => b.type === 'tool_use');
  if (!block || !block.input) return { ok: false, message: 'The analysis came back empty' };
  return { ok: true, result: cleanAnalysis(block.input) };
}

// Always returns a search link. With YOUTUBE_API_KEY set it also returns the top matching videos.
async function findVideos(query) {
  const q = String(query || '').trim().slice(0, 120);
  const searchUrl = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q || 'generator fault');
  const key = process.env.YOUTUBE_API_KEY;
  if (!key || !q) return { searchUrl, videos: [] };
  try {
    const u = new URL('https://www.googleapis.com/youtube/v3/search');
    u.search = new URLSearchParams({ part: 'snippet', type: 'video', maxResults: '3', safeSearch: 'strict', q, key }).toString();
    const r = await fetch(u, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) return { searchUrl, videos: [], message: 'YouTube lookup failed (' + r.status + ')' };
    const j = await r.json();
    const videos = (j.items || [])
      .filter((it) => it && it.id && it.id.videoId)
      .map((it) => ({
        title: String(it.snippet && it.snippet.title || '').slice(0, 160),
        channel: String(it.snippet && it.snippet.channelTitle || '').slice(0, 80),
        url: 'https://www.youtube.com/watch?v=' + encodeURIComponent(it.id.videoId),
      }));
    return { searchUrl, videos };
  } catch (_) {
    return { searchUrl, videos: [], message: 'YouTube lookup failed' };
  }
}

module.exports = { safetyScan, normDg, downloadMedia, transcribe, analyse, findVideos, cleanAnalysis, isTwilioHost };
