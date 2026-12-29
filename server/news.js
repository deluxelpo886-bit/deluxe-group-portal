/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Construction news for the home page, with generator leads flagged.
 *
 * Reads RSS or Atom feeds: the NEWS_FEEDS setting (comma-separated URLs) if
 * set, otherwise two Google News searches. Keeps items from the last 21 days,
 * and marks the ones that mention generators, gensets, diesel or temporary
 * power. Cached 30 minutes. If the feeds cannot be read, the page says so
 * instead of showing made-up items.
 */

// Default: two Google News search feeds (UAE construction projects; generator/genset/temporary power).
// NEWS_FEEDS (comma-separated URLs) overrides these.
const DEFAULT_FEEDS = [
  'https://news.google.com/rss/search?q=UAE+construction+project+tender&hl=en-AE&gl=AE&ceid=AE:en',
  'https://news.google.com/rss/search?q=UAE+generator+OR+genset+OR+%22temporary+power%22&hl=en-AE&gl=AE&ceid=AE:en',
];
const FEEDS = String(process.env.NEWS_FEEDS || '').split(',').map((s) => s.trim()).filter(Boolean);
if (!FEEDS.length) FEEDS.push(...DEFAULT_FEEDS);
const TTL_MS = 30 * 60 * 1000;
const FAIL_TTL_MS = 5 * 60 * 1000;
const MAX_AGE_DAYS = 21;
const GEN_RE = /\b(generators?|gensets?|diesel|temporary power|power supply|power solutions?|standby power|kva|kw)\b/i;

let cache = { at: 0, data: null };

function decode(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/<[^>]+>/g, ' ') // tags that were escaped inside the text
    .replace(/\s+/g, ' ')
    .trim();
}

function tag(block, name) {
  const m = block.match(new RegExp('<' + name + '[^>]*>([\\s\\S]*?)</' + name + '>', 'i'));
  return m ? decode(m[1]) : '';
}

function atomLink(block) {
  const m = block.match(/<link[^>]*href="([^"]+)"[^>]*\/?>/i);
  return m ? m[1] : '';
}

// Works for RSS <item> and Atom <entry>.
function parse(xml, source) {
  const out = [];
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  blocks.forEach((b) => {
    const title = tag(b, 'title');
    const link = tag(b, 'link') || atomLink(b);
    const date = tag(b, 'pubDate') || tag(b, 'updated') || tag(b, 'published') || tag(b, 'dc:date');
    const summary = tag(b, 'description') || tag(b, 'summary') || tag(b, 'content');
    if (!title) return;
    const t = Date.parse(date);
    out.push({
      title,
      link,
      source: tag(b, 'source') || source, // Google News puts the publisher name in <source>
      date: isNaN(t) ? null : new Date(t).toISOString(),
      summary: summary.slice(0, 220),
      generator: GEN_RE.test(title + ' ' + summary),
    });
  });
  return out;
}

// Browser-style User-Agent: some news hosts refuse the default Node client.
const UA = 'Mozilla/5.0 (compatible; DeluxePortal/1.0; +news-reader)';

async function fetchText(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const r = await fetch(url, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/atom+xml, text/xml;q=0.9, */*;q=0.5' },
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.text();
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'timeout' : (e.message || 'request failed'));
  } finally { clearTimeout(timer); }
}

async function latest() {
  if (cache.data && Date.now() - cache.at < (cache.data.ok ? TTL_MS : FAIL_TTL_MS)) return cache.data;
  if (!FEEDS.length) {
    return { ok: false, configured: false, items: [], errors: [], updatedAt: new Date().toISOString() };
  }
  const results = await Promise.all(FEEDS.map(async (url) => {
    const host = (() => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (_) { return 'feed'; } })();
    try {
      const items = parse(await fetchText(url), host);
      if (!items.length) return { ok: false, items: [], error: 'no items in feed (not RSS/Atom?)' };
      return { ok: true, items };
    } catch (e) {
      console.warn('[news] feed failed:', host, e.message);
      return { ok: false, items: [], error: e.message };
    }
  }));
  const errors = results.filter((r) => !r.ok).map((r) => r.error);
  const cutoff = Date.now() - MAX_AGE_DAYS * 86400000;
  const seen = new Set();
  let items = [];
  results.forEach((r) => r.items.forEach((it) => items.push(it)));
  items = items.filter((it) => {
    if (!it.link || seen.has(it.link)) return false;
    seen.add(it.link);
    if (it.date && Date.parse(it.date) < cutoff) return false;
    return true;
  });
  items.sort((a, b) => {
    if (a.generator !== b.generator) return a.generator ? -1 : 1;
    return String(b.date || '').localeCompare(String(a.date || ''));
  });
  const data = {
    ok: results.some((r) => r.ok),
    configured: true,
    updatedAt: new Date().toISOString(),
    items: items.slice(0, 25),
    errors,
  };
  cache = { at: Date.now(), data }; // failures are cached briefly so we do not retry on every page load
  return data;
}

module.exports = { latest, parse, GEN_RE };
