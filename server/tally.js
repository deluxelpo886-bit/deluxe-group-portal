/* Deluxe Fleet & Operations Portal — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C. All rights reserved. Proprietary & confidential. */
'use strict';
/*
 * Tally export.
 *
 * Turns the portal day-book (see finance.ledger) into:
 *   - Tally XML  — the native "Import Data > Vouchers" envelope Tally reads.
 *                  Expenses -> Payment vouchers, invoices -> Sales vouchers,
 *                  petty/loans -> Receipt/Payment. Ledger names are plain words;
 *                  align them to your Tally masters (or let Tally auto-create).
 *   - CSV daybook — a flat day-book any spreadsheet or Tally CSV import opens.
 * Amount sign for Tally: debit is negative, credit is positive, with
 * ISDEEMEDPOSITIVE "Yes" on the debit leg.
 */

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
function tdate(d) { return String(d || '').slice(0, 10).replace(/-/g, ''); }
function n2(v) { return (Math.round((Number(v) || 0) * 100) / 100).toFixed(2); }

function voucher(type, date, narration, legs) {
  let x = '<TALLYMESSAGE xmlns:UDF="TallyUDF">';
  x += '<VOUCHER VCHTYPE="' + esc(type) + '" ACTION="Create" OBJVIEW="Accounting Voucher View">';
  x += '<DATE>' + tdate(date) + '</DATE>';
  x += '<EFFECTIVEDATE>' + tdate(date) + '</EFFECTIVEDATE>';
  x += '<VOUCHERTYPENAME>' + esc(type) + '</VOUCHERTYPENAME>';
  x += '<NARRATION>' + esc(narration) + '</NARRATION>';
  legs.forEach((l) => {
    // debit => amount negative, ISDEEMEDPOSITIVE Yes; credit => positive, No
    const amt = l.debit ? ('-' + n2(l.amount)) : n2(l.amount);
    x += '<ALLLEDGERENTRIES.LIST>';
    x += '<LEDGERNAME>' + esc(l.ledger) + '</LEDGERNAME>';
    x += '<ISDEEMEDPOSITIVE>' + (l.debit ? 'Yes' : 'No') + '</ISDEEMEDPOSITIVE>';
    x += '<AMOUNT>' + amt + '</AMOUNT>';
    x += '</ALLLEDGERENTRIES.LIST>';
  });
  x += '</VOUCHER></TALLYMESSAGE>';
  return x;
}

function paidFromLedger(pf) {
  switch (String(pf || 'cash')) {
    case 'petty': return 'Petty Cash';
    case 'bank': return 'Bank Account';
    case 'loan': return 'Loan Payable';
    case 'credit': return 'Sundry Creditors';
    default: return 'Cash';
  }
}

function buildXml(ledgerData, companyName) {
  const rows = (ledgerData && ledgerData.rows) || [];
  let msgs = '';
  rows.forEach((r) => {
    if (r.kind === 'expense' && r.outAmt > 0) {
      msgs += voucher('Payment', r.date, (r.account || 'Expense') + (r.dg ? ' — ' + r.dg : '') + (r.party ? ' (' + r.party + ')' : ''), [
        { ledger: r.account || 'Expenses', debit: true, amount: r.outAmt },
        { ledger: paidFromLedger(r.paidFrom), debit: false, amount: r.outAmt },
      ]);
    } else if (r.kind === 'invoice' && r.inAmt > 0) {
      const net = (r.net != null ? r.net : r.inAmt);
      const vat = (r.vat != null ? r.vat : 0);
      msgs += voucher('Sales', r.date, 'Invoice ' + r.ref + ' — ' + r.party + (r.dg ? ' (' + r.dg + ')' : ''), [
        { ledger: r.party || 'Sundry Debtors', debit: true, amount: r.inAmt },
        { ledger: r.account || 'Sales', debit: false, amount: net },
        { ledger: 'Output VAT 5%', debit: false, amount: vat },
      ]);
    } else if (r.kind === 'petty') {
      if (r.inAmt > 0) msgs += voucher('Receipt', r.date, 'Petty cash top-up — ' + (r.note || ''), [
        { ledger: 'Petty Cash', debit: true, amount: r.inAmt }, { ledger: 'Cash', debit: false, amount: r.inAmt }]);
      else if (r.outAmt > 0) msgs += voucher('Payment', r.date, 'Petty cash out — ' + (r.note || ''), [
        { ledger: 'Petty Cash Expense', debit: true, amount: r.outAmt }, { ledger: 'Petty Cash', debit: false, amount: r.outAmt }]);
    } else if (r.kind === 'loan') {
      const ledger = 'Loan — ' + (r.party || '');
      if (r.inAmt > 0) msgs += voucher('Receipt', r.date, 'Loan in — ' + (r.party || ''), [
        { ledger: 'Cash', debit: true, amount: r.inAmt }, { ledger: ledger, debit: false, amount: r.inAmt }]);
      else if (r.outAmt > 0) msgs += voucher('Payment', r.date, 'Loan out — ' + (r.party || ''), [
        { ledger: ledger, debit: true, amount: r.outAmt }, { ledger: 'Cash', debit: false, amount: r.outAmt }]);
    }
  });
  return '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<ENVELOPE>'
    + '<HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>'
    + '<BODY><IMPORTDATA>'
    + '<REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME>'
    + '<STATICVARIABLES><SVCURRENTCOMPANY>' + esc(companyName || 'Deluxe Group') + '</SVCURRENTCOMPANY></STATICVARIABLES>'
    + '</REQUESTDESC>'
    + '<REQUESTDATA>' + msgs + '</REQUESTDATA>'
    + '</IMPORTDATA></BODY></ENVELOPE>';
}

function buildCsv(ledgerData) {
  const rows = (ledgerData && ledgerData.rows) || [];
  const head = ['Date', 'Type', 'Reference', 'Party / Account', 'Ledger', 'Generator', 'Debit (out)', 'Credit (in)', 'Note'];
  const esc2 = (v) => {
    const s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const lines = [head.join(',')];
  rows.forEach((r) => {
    lines.push([
      r.date, r.kind, r.ref, r.party, r.account, r.dg || '',
      r.outAmt ? n2(r.outAmt) : '', r.inAmt ? n2(r.inAmt) : '', r.note || '',
    ].map(esc2).join(','));
  });
  // totals line
  lines.push(['', '', '', '', '', 'TOTAL', n2(ledgerData.totalOut), n2(ledgerData.totalIn), 'net ' + n2(ledgerData.net)].map(esc2).join(','));
  return lines.join('\n');
}

module.exports = { buildXml, buildCsv };
