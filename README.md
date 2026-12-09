# SmartMaternal-FKTP — Integrated Antenatal Triage & Vertical Transmission Prevention CDSS

> **Medical Informatics Application Development** — Universitas Islam Indonesia (Informatics – International Program)  
> **Group Name:** DigiSic

**SmartMaternal-FKTP** is a Knowledge-Based Clinical Decision Support System (CDSS) designed for Indonesian Primary Healthcare Centers (**Puskesmas / FKTP**) within Maternal and Child Health (**KIA**) services. It unifies maternal obstetric risk stratification (**Poedji Rochjati Score Card / KSPR** & **POGI Preeclampsia Guidelines**) with Indonesia's national **Triple Elimination** protocol (**HIV, Syphilis, and Hepatitis B**) inside a single forward-chaining clinical interface.

---

## Key Features

- **KIA Triage Queue & Surveillance Dashboard**: Live K1–K6 maternal risk KPIs, tier/lab filtering, Q4 Triple Elimination coverage monitoring, and BPJS FKTP referral compliance.
- **Step 1 — Structured ANC Data Ingestion**: Captures maternal anthropometrics, obstetric history, bedside vitals with **auto-calculated Mean Arterial Pressure (MAP)**, dipstick urine protein, Kemenkes Triple Elimination rapid tests, and boolean acute danger signs.
- **Step 2 & 3 — Dual-Pathway Forward-Chaining CDSS Engine**:
  - **Pathway 1 (Obstetric Scoring & Preeclampsia)**: Baseline KSPR (+2), Rule 1 Maternal Anthropometrics (+4), Rule 2 Nutritional Risk / KEK (+4 + PMT), Rule 3 Prior C-Section (+8), Rule 4 Preeclampsia Emergency Override (`BP ≥ 160/110` or `BP ≥ 140 & Proteinuria ≥ +1`), and `MAP ≥ 90 mmHg` hemodynamic flagging.
  - **Pathway 2 (Triple Elimination — Rule 5)**: Automated neonatal/maternal directives for **HBsAg Reactive** (HBIG 0.5 mL + HepB0 within 24h), **HIV Reactive** (ART verification, hospital delivery, newborn Zidovudine), and **Syphilis Reactive** (Benzathine Penicillin G 2.4M IU IM + partner contact tracing).
  - **Care Pathway Routing (Rule 6)**: Color-coded **KRR (Green)**, **KRT (Yellow)**, and **KRST (Red / Emergency)** routing with danger-sign overrides.
- **Step 4 — Clinician Sign-off, Audit-Logged Override & SISRUTE Dispatch**: Pre-referral stabilization checklist, editable SOAP notes, mandatory clinical justification when overriding CDSS recommendations, printable digital **SISRUTE referral ticket**, and EHR persistence.
- **Knowledge Base & Rule Validation Console**: Transparent view of all IF-THEN production rules plus an automated 5-case verification test suite.

---

## Project Files

- `index.html` — 6-screen clinical web application shell
- `styles.css` — Design tokens synced 1:1 with the Figma design system + printable SISRUTE stylesheet
- `cdss-engine.js` — Deterministic forward-chaining CDSS inference engine & test suite
- `app.js` — Interactive UI state controller, preset clinical cases, and `localStorage` queue persistence
- `server.js` — Optional zero-dependency Node.js local static server

---

## Running Locally

### Option 1: Open directly (zero setup)
Double-click `index.html` in your browser.

### Option 2: Run local HTTP server
```bash
node server.js
```
Then open `http://127.0.0.1:3000`.

### Option 3: Deploy free on GitHub Pages
In your GitHub repository go to **Settings → Pages → Build and deployment → Source: Deploy from a branch (`main` / `/ (root)`)** to get a live public demo URL.

---

## Figma Design System & Interactive Prototype
- [SmartMaternal-FKTP Figma Design & Click-Through Prototype](https://www.figma.com/design/CSFxhbpWpwHqATxejwY9VY/Untitled?node-id=0-1)
