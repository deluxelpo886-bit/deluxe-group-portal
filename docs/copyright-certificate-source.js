const fs = require('fs');
const { chromium } = require('playwright');
const DIR = __dirname;
const emblem = fs.readFileSync(DIR + '/logo-emblem.b64', 'utf8');
const energy = fs.readFileSync(DIR + '/logo-energy.b64', 'utf8');

const html = `<!doctype html><html><head><meta charset="utf-8">
<style>
  @page { size: A4 portrait; margin: 0; }
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family: Georgia, 'Times New Roman', serif; color:#1b2330; }
  .page { width:210mm; height:297mm; position:relative; padding:20mm 18mm; background:#fffdf8; }
  /* ornate border */
  .frame { position:absolute; inset:9mm; border:2px solid #b9922e; border-radius:3mm; }
  .frame:before { content:""; position:absolute; inset:2.4mm; border:0.6mm solid #d8b24c; border-radius:2mm; }
  .inner { position:relative; height:100%; display:flex; flex-direction:column; align-items:center; text-align:center; }
  .emblem { width:34mm; height:34mm; margin-top:2mm; }
  .co { margin-top:3mm; font-size:11.5pt; letter-spacing:.5px; color:#2a3444; }
  .co b { color:#13306b; }
  .rule { width:60mm; height:2px; background:linear-gradient(90deg,transparent,#b9922e,transparent); margin:5mm 0 3mm; }
  .kicker { font-size:9.5pt; letter-spacing:3px; color:#b9922e; text-transform:uppercase; }
  h1 { font-size:24pt; letter-spacing:1px; color:#13306b; margin:3mm 0 1mm; line-height:1.15; }
  h2 { font-size:12pt; font-weight:normal; color:#55617a; font-style:italic; margin-bottom:5mm; }
  .body { font-size:11.3pt; line-height:1.85; color:#2a3444; max-width:150mm; margin:2mm auto 0; }
  .work { font-size:15pt; color:#13306b; font-weight:bold; margin:1mm 0; }
  .grid { margin:7mm auto 0; width:150mm; border-top:1px solid #e3d9bf; }
  .row { display:flex; justify-content:space-between; padding:2.6mm 1mm; border-bottom:1px solid #eee4cc; font-size:10.5pt; }
  .row .k { color:#8a7a4e; letter-spacing:.5px; text-transform:uppercase; font-size:8.6pt; font-family:Arial,sans-serif; }
  .row .v { color:#1b2330; font-weight:bold; text-align:right; }
  .law { margin-top:6mm; font-size:9.3pt; color:#55617a; font-style:italic; max-width:150mm; line-height:1.6; }
  .sealwrap { width:150mm; display:flex; justify-content:flex-end; margin-top:5mm; }
  .sign { margin-top:auto; width:150mm; display:flex; justify-content:space-between; padding-bottom:3mm; }
  .sig { width:62mm; text-align:center; }
  .sig .line { border-top:1.4px solid #1b2330; margin-bottom:1.5mm; }
  .sig .lbl { font-size:9pt; color:#55617a; }
  .seal { width:28mm; height:28mm; border:1.4mm solid #b9922e; border-radius:50%;
          display:flex; flex-direction:column; align-items:center; justify-content:center; color:#b9922e; opacity:.9; transform:rotate(-12deg); }
  .seal .s1 { font-size:7.2pt; letter-spacing:1px; font-family:Arial,sans-serif; }
  .seal .s2 { font-size:12pt; font-weight:bold; }
  .seal .s3 { font-size:6.4pt; font-family:Arial,sans-serif; }
  .foot { font-size:8.3pt; color:#8a93a6; margin-top:2mm; font-family:Arial,sans-serif; }
  .energy { height:9mm; margin-top:4mm; opacity:.95; }
</style></head>
<body><div class="page"><div class="frame"></div><div class="inner">
  <img class="emblem" src="${emblem}">
  <div class="co"><b>DELUXE HEAVY EQUIPMENT RENTAL L.L.C</b> &nbsp;·&nbsp; <b>DELUXE ENERGY SOLUTIONS L.L.C</b><br>Abu Dhabi · United Arab Emirates</div>
  <div class="rule"></div>
  <div class="kicker">Certificate of</div>
  <h1>Software Ownership &amp; Copyright</h1>
  <h2>This is to certify the ownership of the work described below</h2>
  <div class="body">
    This certifies that the software identified below, including its source code,
    design, user interface, databases, artwork and documentation, is the original
    work and <b>exclusive property</b> of the companies named above, and is protected
    by copyright.
    <div class="work">Deluxe Fleet &amp; Operations Portal</div>
    a proprietary fleet-management and operations platform for generator &amp; heavy-equipment rental.
  </div>
  <div class="grid">
    <div class="row"><span class="k">Title of Work</span><span class="v">Deluxe Fleet &amp; Operations Portal</span></div>
    <div class="row"><span class="k">Type of Work</span><span class="v">Computer software (web application / PWA)</span></div>
    <div class="row"><span class="k">Owner / Rights Holder</span><span class="v">Deluxe Heavy Equipment Rental L.L.C &amp; Deluxe Energy Solutions L.L.C</span></div>
    <div class="row"><span class="k">Jurisdiction</span><span class="v">Abu Dhabi, United Arab Emirates</span></div>
    <div class="row"><span class="k">Year of Creation / First Published</span><span class="v">2026</span></div>
    <div class="row"><span class="k">Rights</span><span class="v">All rights reserved — proprietary &amp; confidential</span></div>
  </div>
  <div class="law">
    Protected under UAE Federal Decree-Law No. 38 of 2021 Concerning Copyrights and
    Neighbouring Rights, and international copyright treaties. Unauthorised copying,
    distribution, resale or reverse-engineering is prohibited and may result in civil
    and criminal liability.
  </div>
  <div class="sealwrap"><div class="seal"><div class="s1">DELUXE</div><div class="s2">©</div><div class="s3">PROPRIETARY</div></div></div>
  <div class="sign">
    <div class="sig"><div class="line"></div><div class="lbl">Authorised Signatory — Deluxe</div></div>
    <div class="sig"><div class="line"></div><div class="lbl">Date</div></div>
  </div>
  <div class="foot">© 2026 Deluxe Heavy Equipment Rental L.L.C &amp; Deluxe Energy Solutions L.L.C. · Tel 055 335 6428 / 02 554 5718</div>
</div></div></body></html>`;

(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', args:['--no-sandbox','--headless'] });
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: 'networkidle' });
  await page.pdf({ path: DIR + '/Deluxe-Copyright-Certificate.pdf', width:'210mm', height:'297mm', printBackground:true, preferCSSPageSize:true });
  await browser.close();
  console.log('PDF written');
})();
