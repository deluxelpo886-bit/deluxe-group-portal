/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Accessories supplied with a generator (DB board, cables, changeover switch…).
 *
 * Used by delivery notes (what went out with the unit), return notes (what came
 * back) and the hire contract (what the customer is responsible for). Each entry
 * is { item, qty, note }. The default list is what the form offers; any other
 * item can be typed in as "Other".
 */

const DEFAULT_ACCESSORIES = [
  'Distribution board (DB)',
  'Main power cable',
  'Changeover switch / ATS',
  'Earth cable & rod',
  'Batteries (set)',
  'Fuel hose',
  'Control key & manual',
];

// Keep only well-formed rows; quantity defaults to 1 and is capped to a sane number.
function clean(list) {
  if (!Array.isArray(list)) return [];
  return list.map((r) => {
    const item = String((r && r.item) || '').trim().slice(0, 120);
    const qty = Math.max(0, Math.min(999, Math.floor(Number(r && r.qty)) || 0));
    const note = String((r && r.note) || '').trim().slice(0, 200);
    return { item, qty: qty || 1, note };
  }).filter((r) => r.item);
}

module.exports = { DEFAULT_ACCESSORIES, clean };
