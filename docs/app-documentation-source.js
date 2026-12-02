const fs = require('fs');
const { chromium } = require('playwright');
const DIR = __dirname;
const emblem = fs.readFileSync(DIR + '/logo-emblem.b64', 'utf8');
const heavy  = fs.readFileSync(DIR + '/logo-heavy.b64', 'utf8');
const energy = fs.readFileSync(DIR + '/logo-energy.b64', 'utf8');

const mod = (name, path, desc) =>
  `<div class="mod"><div class="mh"><span class="mn">${name}</span><span class="mp">${path}</span></div><div class="md">${desc}</div></div>`;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  @page { size:A4; margin:16mm 15mm 20mm; }
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family:'Segoe UI',Arial,sans-serif; color:#222a38; font-size:10.3pt; line-height:1.55; }
  h1,h2,h3 { color:#13306b; }
  .cover { page-break-after:always; height:262mm; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; }
  .cover .emb { width:52mm; height:52mm; }
  .cover h1 { font-size:30pt; letter-spacing:.5px; margin:8mm 0 2mm; line-height:1.1; }
  .cover .sub { font-size:14pt; color:#8a6d1f; letter-spacing:4px; text-transform:uppercase; }
  .cover .co { margin-top:10mm; font-size:11.5pt; color:#2a3444; line-height:1.9; }
  .cover .co b { color:#13306b; }
  .cover .meta { margin-top:8mm; font-size:10pt; color:#67718a; }
  .cover .badge { margin-top:7mm; display:inline-block; border:1.5px solid #b9922e; color:#8a6d1f; border-radius:20px; padding:5px 16px; font-size:9pt; letter-spacing:2px; text-transform:uppercase; }
  .cover .line { width:50mm; height:2px; background:linear-gradient(90deg,transparent,#b9922e,transparent); margin:7mm 0; }
  h2 { font-size:15pt; margin:7mm 0 3mm; padding-bottom:2mm; border-bottom:2px solid #eadfbf; }
  h2 .no { color:#b9922e; margin-right:7px; }
  h3 { font-size:11pt; color:#8a6d1f; margin:4mm 0 1.5mm; letter-spacing:.3px; }
  p { margin:0 0 2mm; }
  .lead { color:#3a4457; }
  table.kv { width:100%; border-collapse:collapse; margin:2mm 0 3mm; }
  table.kv td { padding:1.8mm 2mm; border-bottom:1px solid #eef1f5; vertical-align:top; font-size:9.8pt; }
  table.kv td.k { color:#8a6d1f; width:42mm; font-weight:600; }
  .mod { border:1px solid #eef1f5; border-left:3px solid #d8b24c; border-radius:4px; padding:2.2mm 3mm; margin:1.6mm 0; break-inside:avoid; }
  .mod .mh { display:flex; justify-content:space-between; align-items:baseline; }
  .mod .mn { font-weight:700; color:#1b2330; font-size:10pt; }
  .mod .mp { font-family:Consolas,monospace; font-size:8.6pt; color:#5aa2e6; }
  .mod .md { color:#4a5468; font-size:9.3pt; margin-top:.6mm; }
  .note { background:#fbf7ea; border:1px solid #ecdfb8; border-radius:5px; padding:3mm 3.5mm; margin:3mm 0; font-size:9.5pt; color:#5a4e2a; }
  code { background:#f3f5f8; border-radius:3px; padding:1px 4px; font-family:Consolas,monospace; font-size:9pt; color:#13306b; }
  .sec { break-inside:avoid; }
  .toc div { display:flex; justify-content:space-between; padding:1.6mm 0; border-bottom:1px dotted #d9dee6; font-size:10pt; }
  .toc .t { color:#222a38; } .toc .n { color:#b9922e; font-weight:700; }
</style></head><body>

<div class="cover">
  <img class="emb" src="${emblem}">
  <div class="line"></div>
  <div class="sub">System &amp; User Documentation</div>
  <h1>Deluxe Fleet &amp;<br>Operations Portal</h1>
  <div class="co"><b>DELUXE HEAVY EQUIPMENT RENTAL L.L.C</b><br><b>DELUXE ENERGY SOLUTIONS L.L.C</b><br>Abu Dhabi · United Arab Emirates</div>
  <div class="meta">Version 1.0 &nbsp;·&nbsp; December 2026</div>
  <div class="badge">Confidential &amp; Proprietary</div>
</div>

<h2><span class="no">—</span>Contents</h2>
<div class="toc">
  <div><span class="t">1. Overview</span><span class="n">What the app is</span></div>
  <div><span class="t">2. Ownership &amp; Copyright</span><span class="n">Who owns it</span></div>
  <div><span class="t">3. Daily Operations</span><span class="n">Everyday tools</span></div>
  <div><span class="t">4. Service &amp; Planning</span><span class="n">Service tools</span></div>
  <div><span class="t">5. Operations &amp; Reporting</span><span class="n">Reports &amp; money</span></div>
  <div><span class="t">6. Fleet Care</span><span class="n">Parts &amp; breakdowns</span></div>
  <div><span class="t">7. Field-Staff Apps</span><span class="n">Phone apps (PIN)</span></div>
  <div><span class="t">8. Technology</span><span class="n">How it is built</span></div>
  <div><span class="t">9. Data, Backup &amp; Privacy</span><span class="n">Where data lives</span></div>
  <div><span class="t">10. Sign-in &amp; Access</span><span class="n">Logins</span></div>
  <div><span class="t">11. Running &amp; Maintenance</span><span class="n">For the maintainer</span></div>
</div>

<div class="sec">
<h2><span class="no">1</span>Overview</h2>
<p class="lead">The Deluxe Fleet &amp; Operations Portal is a complete, in-house operations platform for a generator and heavy-equipment rental business. It runs the day-to-day work of a live fleet of 130+ diesel generators across Abu Dhabi and the wider UAE, for both Deluxe Heavy Equipment Rental L.L.C and Deluxe Energy Solutions L.L.C.</p>
<p>It is an installable web app (PWA): staff add it to their phone home screen and it works like a native app, with one shared sign-in across every tool. It covers the whole cycle — hiring a generator out, planning and logging services, tracking parts and breakdowns, delivery &amp; pickup proof, billing, and management reporting.</p>
<table class="kv">
  <tr><td class="k">Product</td><td>Deluxe Fleet &amp; Operations Portal</td></tr>
  <tr><td class="k">Owner</td><td>Deluxe Heavy Equipment Rental L.L.C &amp; Deluxe Energy Solutions L.L.C</td></tr>
  <tr><td class="k">In service</td><td>2026</td></tr>
  <tr><td class="k">Type</td><td>Proprietary, confidential web application (PWA)</td></tr>
  <tr><td class="k">Live address</td><td>deluxe-group-portal.onrender.com</td></tr>
</table>
</div>

<div class="sec">
<h2><span class="no">2</span>Ownership &amp; Copyright</h2>
<p>All source code, design, user interface, databases, artwork (including the Deluxe emblem and logos) and documentation are the exclusive property of Deluxe and are protected under <b>UAE Federal Decree-Law No. 38 of 2021 Concerning Copyrights and Neighbouring Rights</b> and international copyright treaties.</p>
<p>Every source file carries a copyright header, the Home page shows a copyright notice, and a signed Ownership &amp; Copyright certificate is kept with company records. "Deluxe", the Deluxe emblem and related logos are trademarks of Deluxe. Unauthorised copying, distribution, resale or reverse-engineering is prohibited.</p>
</div>

<div class="sec">
<h2><span class="no">3</span>Daily Operations</h2>
${mod('Manual Entry','/entry','Log a service, update running hours, or record a hire — the quick everyday entry point.')}
${mod('Morning Command','/command','Start the day: breakdowns → parts needed → jobs to dispatch, in one flow.')}
${mod('Live Fleet Map','/fleet','Every generator pinned on a map with team, customer, running hours and service status.')}
${mod('Log a Service','/service','Enter hours and the filters changed (oil / oil / fuel / air) after a service.')}
${mod('Workshop','/workshop','Generators in the workshop: repair queue, parts and full history.')}
${mod('Growth &amp; Sales','/growth','Leads, site visits and new projects in the pipeline.')}
</div>

<div class="sec">
<h2><span class="no">4</span>Service &amp; Planning</h2>
${mod('Morning Plan','/plan','Route for today, grouped by area.')}
${mod('Service Plan — by Area','/service-areas','Units due / overdue grouped by zone so a team can clear one area at a time; print-ready.')}
${mod('Major Service Schedule','/major-service','1500-hour major services, Sunday by Sunday — one genset per team, from live hours.')}
${mod('Daily Schedule','/schedule','Plan and tick off jobs across the teams.')}
${mod('Monthly Service Report','/service-monthly','How many gensets serviced each month, by technician, with the full list.')}
${mod('Service Report / Service Card','/service-report · /servicecard','Per-generator report and a pre-filled card listing the exact parts to load.')}
${mod('Parts &amp; Oil','/specs','Filters and oil quantities per unit — send on WhatsApp.')}
${mod('Team Vehicle Utilisation','/team','Per service van: last 7 days split between servicing, idle and driving (GPS).')}
</div>

<div class="sec">
<h2><span class="no">5</span>Operations &amp; Reporting</h2>
${mod('Dashboard','/dashboard','Fleet, services, spares and sites at a glance.')}
${mod('Utilisation Report','/utilisation','Heavy vs light-use units, printable on one page.')}
${mod('Genset Size Advisor','/sizing','Customer load / ACs → the right kVA, plus free yard units that fit.')}
${mod('LPO &amp; Billing Tracker','/lpo','PO number, timesheet and invoice per genset, every month.')}
${mod('Fleet P&amp;L','/pnl','Rental income vs service, breakdown and parts cost — per genset.')}
${mod('Rental Income','/rentals','Rates, total income, earning vs idle per genset.')}
${mod('Rental Enquiries / Public Rental Site','/enquiries · /rent','Customers request a genset online; enquiries come in for call-back and convert to hire.')}
${mod('Dispatch to Technicians','/dispatch','Send a job to a technician phone (Hindi / English).')}
${mod('Vehicle Tracking','/vehicles','Company cars shown live on the fleet map.')}
${mod('Service Strategy','/strategy','Dispatch brain — go-now / this-week / hold.')}
${mod('Technicians &amp; Teams','/technicians','Who serviced what, by team and period.')}
${mod('Pre-Delivery Checklist','/predelivery','Checks before a generator leaves the yard — tick and print (Hindi / English).')}
${mod('Health Check','/health','One-tap cross-check of the whole portal.')}
</div>

<div class="sec">
<h2><span class="no">6</span>Fleet Care</h2>
${mod('Spare Parts','/spares','Track each part: Needed → Ordered → Received → Fitted.')}
${mod('Breakdown Log','/breakdowns','Log and resolve breakdowns — response time and repeat offenders.')}
${mod('Data Flags','/flags','Review and fix data-quality issues across the fleet.')}
</div>

<div class="sec">
<h2><span class="no">7</span>Field-Staff Apps <span style="font-size:9pt;color:#8a6d1f">(installable, PIN login)</span></h2>
${mod('Recovery / Transport','/recovery','Delivery &amp; pickup proof: generator photo, GPS location and Emirates ID capture, with automatic AI reading of the Emirates ID. Sent to the office on WhatsApp and backed up; the office can download all records as one file.')}
${mod('Technician App','/tech','Installable app for technicians — jobs and notifications.')}
${mod('Store Keeper App','/store','Installable app for the store — parts and stock.')}
${mod('Procurement App','/proc','Parts to buy from the store — one-tap RFQ to the supplier WhatsApp.')}
</div>

<div class="sec">
<h2><span class="no">8</span>Technology</h2>
<table class="kv">
  <tr><td class="k">Backend</td><td>Node.js 20 + Express 4</td></tr>
  <tr><td class="k">Frontend</td><td>Progressive Web App (installable); hand-built HTML/CSS/JS, 45+ pages; service workers for offline shell and app icons</td></tr>
  <tr><td class="k">AI</td><td>Emirates ID auto-reading via a vision model (reads the image to pre-fill the recovery form; not retained by that call)</td></tr>
  <tr><td class="k">Maps &amp; GPS</td><td>Live fleet map; vehicle / team GPS feeds</td></tr>
  <tr><td class="k">Hosting</td><td>Deployed from the <code>main</code> branch</td></tr>
</table>
</div>

<div class="sec">
<h2><span class="no">9</span>Data, Backup &amp; Privacy</h2>
<p>Operational data (fleet, services, hires, rentals) is stored on the server. Recovery handovers — photos, GPS and Emirates ID — are stored server-side and can be exported in full by the office via <b>Recovery → Recent → Download backup</b> (a dated file to keep on a PC or Google Drive).</p>
<div class="note"><b>Recommendation:</b> take a Recovery backup regularly (e.g. weekly). The server copy is not automatically backed up off-site; an automatic weekly email backup can be added if wanted.</div>
</div>

<div class="sec">
<h2><span class="no">10</span>Sign-in &amp; Access</h2>
<p>The office uses a single sign-in shared across every tool, remembered on the device. Field-staff apps (Recovery, Technician, Store, Procurement) use their own per-person <b>PIN</b> login. Sign-in details are issued by the office and are not shown anywhere in the app.</p>
</div>

<div class="sec">
<h2><span class="no">11</span>Running &amp; Maintenance</h2>
<p>For the maintainer / developer:</p>
<table class="kv">
  <tr><td class="k">Start locally</td><td><code>cd server &amp;&amp; node server.js</code> (install once with <code>npm install</code>)</td></tr>
  <tr><td class="k">Develop on</td><td>a working branch; deploy to <code>main</code> after review</td></tr>
  <tr><td class="k">Change history</td><td>full git history — every change is a dated, authored commit (also a legal record of authorship)</td></tr>
</table>
<p style="margin-top:4mm;color:#67718a;font-size:9pt">This document is part of the proprietary Deluxe Fleet &amp; Operations Portal and is itself confidential. © 2026 Deluxe. All rights reserved.</p>
</div>

</body></html>`;

(async () => {
  const browser = await chromium.launch({ executablePath:'/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', args:['--no-sandbox','--headless'] });
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil:'networkidle' });
  await page.pdf({
    path: DIR + '/Deluxe-App-Documentation.pdf', format:'A4', printBackground:true,
    displayHeaderFooter:true,
    headerTemplate:'<span></span>',
    footerTemplate:'<div style="width:100%;font-size:7.5pt;color:#9aa3b2;font-family:Arial;padding:0 15mm;display:flex;justify-content:space-between;"><span>© 2026 Deluxe — Confidential &amp; Proprietary</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>',
    margin:{ top:'16mm', bottom:'20mm', left:'15mm', right:'15mm' }
  });
  await browser.close();
  console.log('Documentation PDF written');
})();
