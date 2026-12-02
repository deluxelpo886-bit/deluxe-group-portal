# Deluxe Fleet & Operations Portal

**Proprietary software — © 2026 Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C, Abu Dhabi, UAE. All rights reserved.**
See [LICENSE](./LICENSE). Unauthorised copying, distribution or resale is prohibited.

---

## 1. What this is

The Deluxe Fleet & Operations Portal is a complete, in-house operations platform
for a generator / heavy-equipment rental business. It runs the day-to-day
operations of a live fleet of 130+ diesel generators across Abu Dhabi and the
wider UAE, covering both **Deluxe Heavy Equipment Rental L.L.C** and
**Deluxe Energy Solutions L.L.C**.

It is an installable web app (PWA) — staff add it to their phone home screen and
it behaves like a native app, with a single sign-in shared across every tool.

- **Owner:** Deluxe Heavy Equipment Rental L.L.C & Deluxe Energy Solutions L.L.C
- **First built / in service:** 2026
- **Type:** Proprietary, confidential, single-tenant web application
- **Live URL:** deluxe-group-portal.onrender.com

## 2. Ownership & copyright

All source code, design, user interface, databases, artwork (including the Deluxe
emblem and logos) and documentation are the exclusive property of Deluxe and are
protected under **UAE Federal Decree-Law No. 38 of 2021 Concerning Copyrights and
Neighbouring Rights** and international copyright treaties. See `LICENSE` for the
full terms. "Deluxe", the Deluxe emblem and related logos are trademarks of Deluxe.

## 3. Modules (what the app does)

**Daily operations**
- **Manual Entry** (`/entry`) — log a service, update running hours, record a hire.
- **Morning Command** (`/command`) — breakdowns → parts → jobs for the day.
- **Live Fleet Map** (`/fleet`) — every generator pinned on a map with team, customer, hours and service status.
- **Log a Service** (`/service`) — enter hours and filters after a service job.
- **Workshop** (`/workshop`) — generators in the workshop: queue, parts and history.
- **Growth & Sales** (`/growth`) — leads, site visits and new projects.

**Service & planning**
- **Morning Plan** (`/plan`) and **Service Plan by Area** (`/service-areas`) — units due/overdue, grouped by zone.
- **Major Service Schedule** (`/major-service`) — 1500-hour major services, Sunday by Sunday.
- **Daily Schedule** (`/schedule`), **Monthly Service Report** (`/service-monthly`), **Service Report** (`/service-report`), **Service Card** (`/servicecard`).
- **Parts & Oil** (`/specs`) — filters and oil per unit.
- **Team Vehicle Utilisation** (`/team`) — per-van split of servicing vs idle vs driving (GPS).

**Operations & reporting**
- **Dashboard** (`/dashboard`), **Utilisation Report** (`/utilisation`), **Genset Size Advisor** (`/sizing`).
- **LPO & Billing Tracker** (`/lpo`), **Fleet P&L** (`/pnl`), **Rental Income** (`/rentals`).
- **Rental Enquiries** (`/enquiries`) and **Public Rental Site** (`/rent`) — customers request a genset online.
- **Dispatch to Technicians** (`/dispatch`), **Vehicle Tracking** (`/vehicles`), **Service Strategy** (`/strategy`), **Technicians & Teams** (`/technicians`), **Health Check** (`/health`).
- **Pre-Delivery Checklist** (`/predelivery`).

**Fleet care**
- **Spare Parts** (`/spares`), **Breakdown Log** (`/breakdowns`), **Data Flags** (`/flags`).

**Field staff apps (installable, PIN login)**
- **Recovery / Transport** (`/recovery`) — delivery & pickup proof: generator photo, GPS location and Emirates ID capture, with automatic AI reading of the Emirates ID, sent to the office and backed up.
- **Technician App** (`/tech`) — jobs and notifications.
- **Store Keeper App** (`/store`) — parts and stock.
- **Procurement App** (`/proc`) — parts to buy, one-tap RFQ to supplier WhatsApp.

## 4. Technology

- **Backend:** Node.js 20 + Express 4.
- **Frontend:** Progressive Web App (installable), service workers for offline shell and app icons; no heavy framework — hand-built HTML/CSS/JS pages (45+ pages).
- **AI:** Emirates ID auto-reading via vision model (used only to pre-fill the recovery form; the image is read, not retained by that call).
- **Auth:** single fleet login for the office; separate PIN logins for field-staff apps.
- **Data:** JSON seed + data store on the server; office overrides layer; GPS feeds.
- **Hosting:** deployed from the `main` branch.

## 5. Data & privacy

- Operational data (fleet, services, hires, rentals) lives on the server.
- Recovery handovers (photos, GPS, Emirates ID) are stored server-side and can be
  exported in full by the office via **Recovery → Recent → Download backup**.
- Access to every tool is behind a sign-in; field apps use per-person PINs.

## 6. Running it (for the maintainer)

```
cd server
npm install        # from the repo root the first time
node server.js     # starts the portal (default port from the environment)
```

Development happens on a working branch and is deployed to `main` after review.

## 7. Change history

Tracked in the project's git history (every change is a dated, authored commit —
this doubles as a legal record of authorship and creation dates).

---

*This document is part of the proprietary Deluxe Fleet & Operations Portal and is
itself confidential. © 2026 Deluxe. All rights reserved.*
