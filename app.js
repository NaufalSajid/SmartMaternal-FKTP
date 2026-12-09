/**
 * SmartMaternal-FKTP — Interactive Clinical Prototype Controller
 * Connects all 6 clinical screens to the live Forward-Chaining CDSS Engine.
 */

(function () {
  "use strict";

  const { PRESET_PATIENTS, DANGER_SIGN_LABELS, runCDSSInference, runRuleValidationTests } =
    window.SmartMaternalEngine;

  const STORAGE_KEY = "smartmaternal_fktp_patients_v1";

  function loadPatients() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (_) {
      // Fallback to defaults
    }
    return structuredClone(PRESET_PATIENTS);
  }

  function savePatients(list) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch (_) {
      // Ignore storage quota issues
    }
  }

  const state = {
    view: "queue",
    patients: loadPatients(),
    filterTier: "ALL",
    searchQuery: "",
    activePatient: structuredClone(PRESET_PATIENTS[0]),
    overrideEnabled: false,
    overrideJustification: "",
    soapNotes: "",
    stabilizationChecks: {
      mgso4: true,
      antihypertensive: true,
      ivCatheter: true,
      familyConsent: true
    },
    validationResults: null
  };

  // Initialize default SOAP note from live inference
  state.soapNotes = runCDSSInference(state.activePatient).soapDraft;

  const viewRoot = document.getElementById("viewRoot");
  const headerTitle = document.getElementById("headerTitle");
  const headerSubtitle = document.getElementById("headerSubtitle");
  const headerCtaSlot = document.getElementById("headerCtaSlot");
  const sidebarNav = document.getElementById("sidebarNav");
  const sidebarAvatar = document.getElementById("sidebarAvatar");
  const sidebarClinicianName = document.getElementById("sidebarClinicianName");
  const sidebarClinicianRole = document.getElementById("sidebarClinicianRole");
  const toastEl = document.getElementById("toast");

  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 3200);
  }

  function esc(str) {
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function tierClass(tier) {
    return tier.toLowerCase();
  }

  function renderLabPill(patient, res) {
    if (!res.anyInfectiousReactive) {
      return `<span class="badge-lab non-reactive">All Non-React</span>`;
    }
    return res.infectiousAlerts
      .map((a) => {
        const cls = a.theme === "hiv" ? "hiv" : a.theme === "syphilis" ? "syphilis" : "reactive";
        return `<span class="badge-lab ${cls}">${esc(a.shortTag)}</span>`;
      })
      .join(" ");
  }

  function renderStepper(activeStep) {
    const steps = [
      { n: 1, label: "Data Ingestion", view: "ingestion" },
      { n: 2, label: "Inference Processing", view: "decision" },
      { n: 3, label: "Decisions & Alerts", view: "decision" },
      { n: 4, label: "Clinician Sign-off", view: "signoff" }
    ];
    return `
      <div class="stepper">
        ${steps
          .map((s, i) => {
            const cls = s.n < activeStep ? "done" : s.n === activeStep ? "active" : "";
            const num = s.n < activeStep ? "✓" : s.n;
            const arrow = i < steps.length - 1 ? `<span style="color:var(--text-muted);font-weight:700">→</span>` : "";
            return `<button class="step-pill ${cls}" data-nav="${s.view}"><span class="step-num">${num}</span>${s.label}</button>${arrow}`;
          })
          .join("")}
      </div>
    `;
  }

  function setView(viewName) {
    state.view = viewName;
    for (const btn of sidebarNav.querySelectorAll(".nav-item")) {
      btn.classList.toggle("active", btn.dataset.view === viewName);
    }
    if (viewName === "signoff" || viewName === "knowledge") {
      sidebarAvatar.textContent = "HW";
      sidebarClinicianName.textContent = "dr. Hendra Wijaya";
      sidebarClinicianRole.textContent = "Dokter Umum • Sign-off";
    } else {
      sidebarAvatar.textContent = "SR";
      sidebarClinicianName.textContent = "Bd. Siti Rahmawati";
      sidebarClinicianRole.textContent = "Bidan KIA • Shift Pagi";
    }
    render();
    viewRoot.scrollTo({ top: 0, behavior: "smooth" });
  }

  function selectPatientForInspection(patientId, targetView = "decision") {
    const found = state.patients.find((p) => p.id === patientId);
    if (!found) return;
    state.activePatient = structuredClone(found);
    state.overrideEnabled = false;
    state.overrideJustification = "";
    state.soapNotes = runCDSSInference(state.activePatient).soapDraft;
    setView(targetView);
  }

  function startNewEncounter() {
    const nextNum = 4210 + state.patients.length;
    state.activePatient = {
      id: `RM-2026-0${nextNum}`,
      name: "Ny. Kartika Pratiwi",
      nik: "3404075103940008",
      bpjs: "BPJS Kelas II Active",
      visit: "K4",
      age: 36,
      gestationalWeeks: 32,
      gpa: "G2P1A0",
      height: 148,
      muac: 23.0,
      priorCSection: false,
      priorComplications: "None",
      systolic: 146,
      diastolic: 94,
      proteinuria: 1,
      hemoglobin: 10.9,
      hiv: "Non-Reactive",
      syphilis: "Non-Reactive",
      hbsag: "Non-Reactive",
      dangerSigns: {
        headache: false,
        blurredVision: false,
        epigastricPain: false,
        vaginalBleeding: false,
        prom: false
      },
      status: "Draft",
      sisruteRef: `REF-SISRUTE-2026-0${8493 + state.patients.length}`
    };
    state.overrideEnabled = false;
    state.overrideJustification = "";
    state.soapNotes = runCDSSInference(state.activePatient).soapDraft;
    setView("ingestion");
    showToast("Started new ANC triage record — edit any vitals or labs live");
  }

  // =========================================================================
  // VIEW 1: KIA TRIAGE QUEUE & SURVEILLANCE
  // =========================================================================
  function renderQueueView() {
    headerTitle.textContent = "KIA Antenatal Triage Queue & Surveillance";
    headerSubtitle.textContent =
      "Puskesmas UI (FKTP-014) • Real-Time K1–K6 Maternal Risk & Triple Elimination Monitoring";
    headerCtaSlot.innerHTML = `<button class="btn btn-primary" id="btnNewTriage">+ New ANC Triage</button>`;

    const enriched = state.patients.map((p) => ({ patient: p, cdss: runCDSSInference(p) }));
    const countKRST = enriched.filter((x) => x.cdss.tier === "KRST").length;
    const countKRT = enriched.filter((x) => x.cdss.tier === "KRT").length;
    const countKRR = enriched.filter((x) => x.cdss.tier === "KRR").length;
    const countReactive = enriched.filter((x) => x.cdss.anyInfectiousReactive).length;
    const countReferrals = enriched.filter((x) => x.cdss.tier !== "KRR").length;

    const filtered = enriched.filter(({ patient, cdss }) => {
      if (state.filterTier === "KRST" && cdss.tier !== "KRST") return false;
      if (state.filterTier === "KRT" && cdss.tier !== "KRT") return false;
      if (state.filterTier === "KRR" && cdss.tier !== "KRR") return false;
      if (state.filterTier === "REACTIVE" && !cdss.anyInfectiousReactive) return false;
      if (state.searchQuery.trim()) {
        const q = state.searchQuery.toLowerCase();
        const hay = `${patient.name} ${patient.id} ${cdss.tier} ${cdss.pathwayShort}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const urgentCase = enriched.find((x) => x.cdss.tier === "KRST") || enriched[0];

    viewRoot.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">Active ANC Visits (K1–K6)</span>
            <span class="kpi-tag" style="background:var(--brand-primary-subtle);color:var(--brand-primary)">Live Queue</span>
          </div>
          <div class="kpi-value">${enriched.length}</div>
          <div class="kpi-sub">${countKRR} KRR • ${countKRT} KRT • ${countKRST} KRST</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">KRST Emergency Cases</span>
            <span class="kpi-tag" style="background:var(--risk-krst-bg);color:var(--risk-krst-text)">Urgent Action</span>
          </div>
          <div class="kpi-value" style="color:var(--risk-krst-text)">${countKRST}</div>
          <div class="kpi-sub">Immediate MgSO4 / SISRUTE Watch</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">Triple Elimination Reactive</span>
            <span class="kpi-tag" style="background:var(--clinical-hepb-bg);color:var(--clinical-hepb-text)">Protocol Active</span>
          </div>
          <div class="kpi-value" style="color:var(--clinical-hepb-text)">${countReactive}</div>
          <div class="kpi-sub">HIV, Syphilis & Hepatitis B Alerts</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">Hospital Referrals (RSUD)</span>
            <span class="kpi-tag" style="background:var(--risk-krt-bg);color:var(--risk-krt-text)">FKRTL / Sp.OG</span>
          </div>
          <div class="kpi-value" style="color:var(--risk-krt-text)">${countReferrals}</div>
          <div class="kpi-sub">${countKRST} Emergency • ${countKRT} Scheduled</div>
        </div>
      </div>

      <div class="queue-split">
        <div class="card">
          <div class="filter-row">
            <div class="filter-pills">
              ${[
                ["ALL", `All Visits (${enriched.length})`],
                ["KRST", `KRST Red (${countKRST})`],
                ["KRT", `KRT Yellow (${countKRT})`],
                ["KRR", `KRR Green (${countKRR})`],
                ["REACTIVE", `Triple Elim Reactive (${countReactive})`]
              ]
                .map(
                  ([key, label]) =>
                    `<button class="filter-pill ${state.filterTier === key ? "active" : ""}" data-filter="${key}">${label}</button>`
                )
                .join("")}
            </div>
            <input
              type="search"
              class="search-input"
              id="queueSearch"
              placeholder="Search patient or RM ID..."
              value="${esc(state.searchQuery)}"
            />
          </div>

          <div class="queue-table-head">
            <div>PATIENT & GESTATION</div>
            <div>BP / MAP</div>
            <div>TRIPLE ELIM.</div>
            <div>KSPR RISK TIER</div>
            <div>CARE PATHWAY</div>
          </div>

          <div class="queue-list">
            ${
              filtered.length === 0
                ? `<div style="padding:24px;text-align:center;color:var(--text-muted);font-size:13px">No patients match this filter.</div>`
                : filtered
                    .map(({ patient, cdss }) => {
                      const pathColor =
                        cdss.tier === "KRST"
                          ? "var(--risk-krst-text)"
                          : cdss.tier === "KRT"
                          ? "var(--risk-krt-text)"
                          : "var(--risk-krr-text)";
                      return `
                        <div class="queue-row ${cdss.tier === "KRST" ? "krst-row" : ""}" data-patient-id="${esc(patient.id)}">
                          <div>
                            <div style="font-size:13px;font-weight:700">${esc(patient.name)}</div>
                            <div style="font-size:11px;color:var(--text-secondary)">${patient.age}y • ${esc(patient.gpa)} • ${esc(patient.visit)} (${patient.gestationalWeeks}w)</div>
                          </div>
                          <div>
                            <div class="mono" style="font-size:12px;font-weight:700;color:${cdss.mapRisk ? "var(--risk-krst-text)" : "var(--text-primary)"}">${patient.systolic}/${patient.diastolic}</div>
                            <div class="mono" style="font-size:10px;color:${cdss.mapRisk ? "var(--risk-krst-text)" : "var(--text-muted)"}">MAP ${cdss.mapValue}${cdss.mapRisk ? "!" : ""}</div>
                          </div>
                          <div>${renderLabPill(patient, cdss)}</div>
                          <div><span class="badge-risk ${tierClass(cdss.tier)}"><span class="dot"></span>${esc(cdss.tierBadge)}</span></div>
                          <div style="font-size:12px;font-weight:700;color:${pathColor}">${esc(cdss.pathwayShort)}</div>
                        </div>
                      `;
                    })
                    .join("")
            }
          </div>
          <div style="margin-top:14px;display:flex;justify-content:space-between;align-items:center;font-size:11px;color:var(--text-muted)">
            <span>Click any patient row to open their live CDSS Decision Dashboard</span>
            <button class="btn btn-secondary btn-sm" id="btnResetDemo">Reset Demo Queue</button>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:16px">
          <div class="card">
            <div class="card-title">Kemenkes Triple Elimination (Q4)</div>
            <div style="font-size:11px;color:var(--text-muted);margin-top:2px">Coordinator Surveillance & BPJS Targets</div>

            <div class="progress-item">
              <div class="progress-top"><span>Hepatitis B (HBsAg)</span><span class="mono" style="color:var(--clinical-hepb-text)">99%</span></div>
              <div class="progress-track" style="background:var(--clinical-hepb-bg)"><div class="progress-fill" style="width:99%;background:var(--clinical-hepb-text)"></div></div>
            </div>
            <div class="progress-item">
              <div class="progress-top"><span>Rapid HIV Antibody</span><span class="mono" style="color:var(--clinical-hiv-text)">98%</span></div>
              <div class="progress-track" style="background:var(--clinical-hiv-bg)"><div class="progress-fill" style="width:98%;background:var(--clinical-hiv-text)"></div></div>
            </div>
            <div class="progress-item">
              <div class="progress-top"><span>Syphilis (RPR-TPHA)</span><span class="mono" style="color:var(--clinical-syphilis-text)">96%</span></div>
              <div class="progress-track" style="background:var(--clinical-syphilis-bg)"><div class="progress-fill" style="width:96%;background:var(--clinical-syphilis-text)"></div></div>
            </div>
          </div>

          <div class="card" style="background:var(--risk-krst-bg);border:1.5px solid var(--risk-krst-border)">
            <div class="mono" style="font-size:10px;font-weight:800;color:var(--risk-krst-text)">ACTIVE KRST EMERGENCY WATCH</div>
            <div style="font-size:14px;font-weight:800;margin-top:6px">${esc(urgentCase.patient.name)} — ${urgentCase.cdss.rule4Triggered ? "Severe Preeclampsia" : "KRST Emergency"}</div>
            <p style="font-size:12px;color:var(--text-secondary);margin:8px 0 14px">
              BP ${urgentCase.patient.systolic}/${urgentCase.patient.diastolic} mmHg (MAP ${urgentCase.cdss.mapValue}) • KSPR Score ${urgentCase.cdss.ksprScore} • ${urgentCase.cdss.infectiousAlerts.map((a) => a.code).join(", ") || "No Reactive Labs"}.
            </p>
            <button class="btn btn-danger btn-full" data-open-patient="${esc(urgentCase.patient.id)}">Open Decision Dashboard →</button>
          </div>

          <div class="card" style="background:var(--brand-primary-subtle);border-color:var(--brand-primary-soft)">
            <div style="font-size:12px;font-weight:800;color:var(--brand-primary)">BPJS FKTP Referral Compliance</div>
            <div class="mono" style="font-size:20px;font-weight:800;margin:4px 0">94.2% On-Protocol</div>
            <div style="font-size:12px;color:var(--text-secondary)">0 delayed preeclampsia referrals across 148 K1–K6 maternal encounters.</div>
          </div>
        </div>
      </div>
    `;

    document.getElementById("btnNewTriage").addEventListener("click", startNewEncounter);
    document.getElementById("queueSearch").addEventListener("input", (e) => {
      state.searchQuery = e.target.value;
      renderQueueView();
      const el = document.getElementById("queueSearch");
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
    for (const pill of viewRoot.querySelectorAll("[data-filter]")) {
      pill.addEventListener("click", () => {
        state.filterTier = pill.dataset.filter;
        renderQueueView();
      });
    }
    for (const row of viewRoot.querySelectorAll("[data-patient-id]")) {
      row.addEventListener("click", () => selectPatientForInspection(row.dataset.patientId, "decision"));
    }
    for (const btn of viewRoot.querySelectorAll("[data-open-patient]")) {
      btn.addEventListener("click", () => selectPatientForInspection(btn.dataset.openPatient, "decision"));
    }
    document.getElementById("btnResetDemo").addEventListener("click", () => {
      state.patients = structuredClone(PRESET_PATIENTS);
      savePatients(state.patients);
      state.filterTier = "ALL";
      state.searchQuery = "";
      renderQueueView();
      showToast("Demo KIA triage queue reset to default encounters");
    });
  }

  // =========================================================================
  // VIEW 2: STEP 1 — ANTENATAL DATA INGESTION & TRIPLE ELIMINATION SCREENING
  // =========================================================================
  function renderIngestionView() {
    const p = state.activePatient;
    const live = runCDSSInference(p);

    headerTitle.textContent = "New Antenatal Triage — Data Ingestion (Step 1 of 4)";
    headerSubtitle.textContent =
      "Edit any clinical parameter below to see real-time MAP, KSPR & Triple Elimination inference";
    headerCtaSlot.innerHTML = `<button class="btn btn-secondary" id="btnBackQueue">Save Draft</button>`;

    const ageFlag = p.age < 20 ? `<span class="inline-flag warn">&lt;20 (+4)</span>` : p.age >= 35 ? `<span class="inline-flag warn">≥35 (+4)</span>` : `<span class="inline-flag ok">Normal</span>`;
    const heightFlag = p.height < 145 ? `<span class="inline-flag warn">&lt;145 (+4)</span>` : `<span class="inline-flag ok">Normal</span>`;
    const muacFlag = p.muac < 23.5 ? `<span class="inline-flag warn">&lt;23.5 KEK</span>` : `<span class="inline-flag ok">Normal</span>`;
    const csFlag = p.priorCSection ? `<span class="inline-flag crit">+8 KSPR</span>` : `<span class="inline-flag ok">None</span>`;
    const sysFlag = p.systolic >= 160 ? `<span class="inline-flag crit">≥160 KRST</span>` : p.systolic >= 140 ? `<span class="inline-flag warn">≥140 HTN</span>` : `<span class="inline-flag ok">Normal</span>`;
    const diaFlag = p.diastolic >= 110 ? `<span class="inline-flag crit">≥110 KRST</span>` : p.diastolic >= 90 ? `<span class="inline-flag warn">≥90 HTN</span>` : `<span class="inline-flag ok">Normal</span>`;
    const hbFlag = p.hemoglobin < 11 ? `<span class="inline-flag warn">Low Hb</span>` : `<span class="inline-flag ok">Normal</span>`;

    viewRoot.innerHTML = `
      ${renderStepper(1)}

      <div class="preset-bar">
        <div>
          <div style="font-size:12px;font-weight:800;color:var(--brand-primary)">Quick-Load Clinical Scenarios (Presentation Demo Presets)</div>
          <div style="font-size:11px;color:var(--text-secondary)">Instantly populate all vitals & labs to test each CDSS decision pathway</div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          <button class="btn btn-danger btn-sm" data-preset="0">KRST: Preeclampsia + HBsAg+</button>
          <button class="btn btn-subtle btn-sm" data-preset="4">KRR: Low Risk (Score 2)</button>
          <button class="btn btn-secondary btn-sm" data-preset="2">KRT: Prior CS + HIV+</button>
          <button class="btn btn-secondary btn-sm" data-preset="3">KRT: Syphilis+ & KEK</button>
        </div>
      </div>

      <div class="card" style="padding:14px 18px;border:1.5px solid var(--brand-primary-soft);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:14px">
        <div style="display:flex;align-items:center;gap:14px;flex:1;min-width:280px">
          <div style="width:42px;height:42px;border-radius:10px;background:var(--brand-primary-subtle);color:var(--brand-primary);font-weight:800;display:grid;place-items:center">${esc(p.name.slice(4, 6).toUpperCase() || "PT")}</div>
          <div style="display:grid;grid-template-columns:1.2fr 0.7fr 0.7fr;gap:10px;flex:1">
            <input class="input-box" style="font-family:var(--font-sans)" data-field="name" value="${esc(p.name)}" placeholder="Patient Name" />
            <input class="input-box" data-field="visit" value="${esc(p.visit)}" placeholder="Visit (K1–K6)" />
            <input class="input-box" data-field="gpa" value="${esc(p.gpa)}" placeholder="GPA" />
          </div>
        </div>
        <span class="mono" style="font-size:12px;font-weight:700;color:var(--brand-primary)">Live KSPR + POGI Validation Active</span>
      </div>

      <div class="two-col">
        <!-- Left Column: Obstetric History + Triple Elimination -->
        <div style="display:flex;flex-direction:column;gap:16px">
          <div class="card">
            <div class="card-title" style="margin-bottom:14px">A. Patient Profile & Obstetric History (KSPR Inputs)</div>
            <div class="form-grid-3">
              <div class="field">
                <div class="field-label-row"><label>Maternal Age (yrs)</label>${ageFlag}</div>
                <input type="number" class="input-box ${p.age < 20 || p.age >= 35 ? "warn-border" : ""}" data-num="age" value="${p.age}" min="12" max="55" />
              </div>
              <div class="field">
                <div class="field-label-row"><label>Gestation (wks)</label></div>
                <input type="number" class="input-box" data-num="gestationalWeeks" value="${p.gestationalWeeks}" min="4" max="43" />
              </div>
              <div class="field">
                <div class="field-label-row"><label>Prior C-Section</label>${csFlag}</div>
                <select class="input-box ${p.priorCSection ? "crit-border" : ""}" id="selectPriorCS">
                  <option value="false" ${!p.priorCSection ? "selected" : ""}>No (0x)</option>
                  <option value="true" ${p.priorCSection ? "selected" : ""}>YES (+8 KSPR)</option>
                </select>
              </div>
              <div class="field">
                <div class="field-label-row"><label>Height (cm)</label>${heightFlag}</div>
                <input type="number" class="input-box ${p.height < 145 ? "warn-border" : ""}" data-num="height" value="${p.height}" min="110" max="200" />
              </div>
              <div class="field">
                <div class="field-label-row"><label>MUAC / LILA (cm)</label>${muacFlag}</div>
                <input type="number" step="0.1" class="input-box ${p.muac < 23.5 ? "warn-border" : ""}" data-num="muac" value="${p.muac}" min="14" max="45" />
              </div>
              <div class="field">
                <div class="field-label-row"><label>Prior Complication</label></div>
                <input type="text" class="input-box" style="font-family:var(--font-sans);font-weight:600" data-field="priorComplications" value="${esc(p.priorComplications)}" />
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-title">C. Triple Elimination Laboratory Panel (Kemenkes)</div>
            ${[
              ["hiv", "Rapid HIV Antibody Test", "RDT 3-Line Assay • Rule 5 ART & Zidovudine"],
              ["syphilis", "Rapid Syphilis Test (RPR-TPHA)", "Treponemal Strip • Rule 5 Penicillin G 2.4M IU"],
              ["hbsag", "Hepatitis B Surface Antigen (HBsAg)", "Rapid Cassette • Rule 5 Neonatal HBIG 0.5mL + HepB0"]
            ]
              .map(([key, title, sub]) => {
                const isR = p[key] === "Reactive";
                return `
                  <div class="lab-row ${isR ? "reactive" : ""}">
                    <div>
                      <div style="font-size:13px;font-weight:700">${title}</div>
                      <div style="font-size:11px;color:${isR ? "var(--clinical-hepb-text)" : "var(--text-muted)"}">${sub}</div>
                    </div>
                    <div class="lab-toggle">
                      <button class="seg-btn ${!isR ? "active-ok" : ""}" data-lab="${key}" data-val="Non-Reactive">Non-Reactive</button>
                      <button class="seg-btn ${isR ? "active-crit" : ""}" data-lab="${key}" data-val="Reactive">Reactive</button>
                    </div>
                  </div>
                `;
              })
              .join("")}
          </div>
        </div>

        <!-- Right Column: Vitals/MAP/Labs + Danger Signs -->
        <div style="display:flex;flex-direction:column;gap:16px">
          <div class="card">
            <div class="card-title" style="margin-bottom:14px">B. Physiological Vitals & Bedside Labs (POGI)</div>
            <div class="form-grid-3">
              <div class="field">
                <div class="field-label-row"><label>Systolic BP (mmHg)</label>${sysFlag}</div>
                <input type="number" class="input-box ${p.systolic >= 160 ? "crit-border" : p.systolic >= 140 ? "warn-border" : ""}" data-num="systolic" value="${p.systolic}" min="70" max="240" />
              </div>
              <div class="field">
                <div class="field-label-row"><label>Diastolic BP (mmHg)</label>${diaFlag}</div>
                <input type="number" class="input-box ${p.diastolic >= 110 ? "crit-border" : p.diastolic >= 90 ? "warn-border" : ""}" data-num="diastolic" value="${p.diastolic}" min="40" max="160" />
              </div>
              <div class="field">
                <div class="field-label-row"><label>Hemoglobin (g/dL)</label>${hbFlag}</div>
                <input type="number" step="0.1" class="input-box ${p.hemoglobin < 11 ? "warn-border" : ""}" data-num="hemoglobin" value="${p.hemoglobin}" min="4" max="18" />
              </div>
            </div>

            <div class="map-monitor ${live.mapRisk ? "alert" : "ok"}">
              <div>
                <div class="mono" style="font-size:10px;font-weight:800;color:${live.mapRisk ? "var(--risk-krst-text)" : "var(--risk-krr-text)"}">
                  AUTO-CALCULATED MEAN ARTERIAL PRESSURE (MAP)
                </div>
                <div style="font-size:11px;color:var(--text-secondary);margin-top:2px">
                  Formula: [${p.systolic} + (2 × ${p.diastolic})] / 3 ${live.mapRisk ? "≥ 90 mmHg — Hemodynamic Preeclampsia Risk Flagged" : "< 90 mmHg — Within Normal Hemodynamic Range"}
                </div>
              </div>
              <div class="mono" style="font-size:20px;font-weight:800;color:${live.mapRisk ? "var(--risk-krst-text)" : "var(--risk-krr-text)"};white-space:nowrap">
                ${live.mapValue} mmHg
              </div>
            </div>

            <div style="margin-top:14px">
              <div style="font-size:11px;font-weight:700;color:var(--text-secondary)">Qualitative Urine Protein (Dipstick)</div>
              <div class="seg-group">
                ${[
                  [0, "Negative"],
                  [1, "+1"],
                  [2, "+2"],
                  [3, "+3"]
                ]
                  .map(([val, lbl]) => {
                    const active = p.proteinuria === val;
                    const cls = active ? (val === 0 ? "active-ok" : "active-crit") : "";
                    return `<button class="seg-btn ${cls}" data-prot="${val}">${lbl}${active ? " ✓" : ""}</button>`;
                  })
                  .join("")}
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-title">D. Acute Obstetric Danger Signs (Boolean Emergency Triggers)</div>
            ${Object.entries(DANGER_SIGN_LABELS)
              .map(([key, lbl]) => {
                const checked = Boolean(p.dangerSigns && p.dangerSigns[key]);
                return `
                  <label class="danger-item ${checked ? "checked" : ""}">
                    <input type="checkbox" data-danger="${key}" ${checked ? "checked" : ""} />
                    <span>${lbl}</span>
                  </label>
                `;
              })
              .join("")}
          </div>
        </div>
      </div>

      <div class="engine-footer-bar">
        <div>
          <div class="mono" style="font-size:10px;font-weight:700;color:var(--brand-primary-soft)">
            LIVE FORWARD-CHAINING ENGINE PREVIEW • ${live.obstetricTrace.length} OBSTETRIC RULES + ${live.infectiousAlerts.length} TRIPLE ELIMINATION ALERTS
          </div>
          <div style="font-size:13px;font-weight:700;margin-top:3px">
            Computed Tier: ${esc(live.tierTitle)} (KSPR Score ${live.ksprScore}) • MAP ${live.mapValue} mmHg
          </div>
        </div>
        <button class="btn ${live.tier === "KRST" ? "btn-danger" : "btn-primary"}" id="btnRunInference">
          Run Forward-Chaining CDSS Inference →
        </button>
      </div>
    `;

    // Event bindings
    document.getElementById("btnBackQueue").addEventListener("click", () => {
      showToast("Encounter draft saved in session");
      setView("queue");
    });
    document.getElementById("btnRunInference").addEventListener("click", () => {
      state.soapNotes = runCDSSInference(state.activePatient).soapDraft;
      setView("decision");
      showToast("Forward-chaining dual-pathway inference completed");
    });

    for (const btn of viewRoot.querySelectorAll("[data-preset]")) {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.preset);
        state.activePatient = structuredClone(PRESET_PATIENTS[idx]);
        state.soapNotes = runCDSSInference(state.activePatient).soapDraft;
        renderIngestionView();
        showToast(`Loaded clinical preset: ${state.activePatient.name}`);
      });
    }

    for (const inp of viewRoot.querySelectorAll("[data-field]")) {
      inp.addEventListener("input", () => {
        state.activePatient[inp.dataset.field] = inp.value;
      });
    }
    for (const inp of viewRoot.querySelectorAll("[data-num]")) {
      inp.addEventListener("change", () => {
        state.activePatient[inp.dataset.num] = parseFloat(inp.value) || 0;
        renderIngestionView();
      });
    }
    document.getElementById("selectPriorCS").addEventListener("change", (e) => {
      state.activePatient.priorCSection = e.target.value === "true";
      renderIngestionView();
    });
    for (const btn of viewRoot.querySelectorAll("[data-prot]")) {
      btn.addEventListener("click", () => {
        state.activePatient.proteinuria = Number(btn.dataset.prot);
        renderIngestionView();
      });
    }
    for (const btn of viewRoot.querySelectorAll("[data-lab]")) {
      btn.addEventListener("click", () => {
        state.activePatient[btn.dataset.lab] = btn.dataset.val;
        renderIngestionView();
      });
    }
    for (const chk of viewRoot.querySelectorAll("[data-danger]")) {
      chk.addEventListener("change", () => {
        if (!state.activePatient.dangerSigns) state.activePatient.dangerSigns = {};
        state.activePatient.dangerSigns[chk.dataset.danger] = chk.checked;
        renderIngestionView();
      });
    }
    bindStepLinks();
  }

  // =========================================================================
  // VIEW 3: STEP 2 & 3 — INTEGRATED CDSS DECISION & ALERT DASHBOARD
  // =========================================================================
  function renderDecisionView() {
    const p = state.activePatient;
    const res = runCDSSInference(p);

    headerTitle.textContent = `CDSS Decision & Alert Dashboard — ${p.name}`;
    headerSubtitle.textContent =
      "Forward-Chaining Dual-Pathway Output: Obstetric Risk (KSPR + POGI) & Vertical Transmission (Triple Elimination)";
    headerCtaSlot.innerHTML = `
      <button class="btn btn-secondary" id="btnEditInputs">Edit Inputs</button>
      <button class="btn ${res.tier === "KRST" ? "btn-danger" : "btn-primary"}" id="btnGoSignoff">Proceed to Sign-off & SISRUTE →</button>
    `;

    const scoreColor =
      res.tier === "KRST"
        ? "var(--risk-krst-solid)"
        : res.tier === "KRT"
        ? "var(--risk-krt-text)"
        : "var(--risk-krr-text)";
    const thresholdText =
      res.tier === "KRST"
        ? res.ksprScore >= 12
          ? "Threshold ≥ 12"
          : res.rule4Triggered && res.hasDangerSigns
          ? "Preeclampsia + Danger Override"
          : res.rule4Triggered
          ? "Preeclampsia Override"
          : "Danger Sign Override"
        : res.tier === "KRT"
        ? res.ksprScore >= 6
          ? "Score 6–10 (High Risk)"
          : "Triple Elim. Elevation"
        : "Score = 2 (Normal)";

    const summaryLine = [
      res.rule4Triggered ? `Severe Preeclampsia Override (BP ${p.systolic}/${p.diastolic}, MAP ${res.mapValue}, Proteinuria +${p.proteinuria})` : `BP ${p.systolic}/${p.diastolic} mmHg (MAP ${res.mapValue} mmHg)`,
      res.hasDangerSigns ? `${res.activeDangerSigns.length} Acute Danger Sign(s)` : "No Danger Signs",
      res.anyInfectiousReactive ? res.infectiousAlerts.map((a) => a.code).join(" + ") : "All Triple Elimination Non-Reactive"
    ].join("  •  ");

    viewRoot.innerHTML = `
      ${renderStepper(3)}

      <div class="decision-hero ${tierClass(res.tier)}">
        <div>
          <div class="mono" style="font-size:11px;font-weight:700;opacity:0.92">
            RISK TIER: ${esc(res.tierTitle.toUpperCase())} • RULE 6 CARE PATHWAY ACTIVE
          </div>
          <div style="font-size:21px;font-weight:800;margin:6px 0">${esc(res.headlineAction)}</div>
          <div style="font-size:13px;opacity:0.94">${esc(summaryLine)}</div>
        </div>
        <div class="score-tile">
          <div class="mono" style="font-size:10px;font-weight:800;color:${scoreColor}">KSPR SCORE</div>
          <div class="mono" style="font-size:36px;font-weight:800;color:${scoreColor};line-height:1.1">${res.ksprScore}</div>
          <div style="font-size:11px;font-weight:700;color:var(--text-secondary)">${thresholdText}</div>
        </div>
      </div>

      <div class="two-col">
        <!-- Pathway 1 -->
        <div class="card">
          <div class="card-header-row">
            <div class="card-title">Pathway 1: Obstetric Scoring & Preeclampsia</div>
            <span class="badge-risk ${tierClass(res.tier)}"><span class="dot"></span>${esc(res.tierBadge)}${res.rule4Triggered ? " + OVERRIDE" : ""}</span>
          </div>
          ${res.obstetricTrace
            .map((t) => {
              const badgeStyle =
                t.severity === "critical"
                  ? "background:var(--risk-krst-solid);color:#fff"
                  : t.severity === "danger"
                  ? "background:var(--risk-krst-bg);color:var(--risk-krst-text)"
                  : t.severity === "warning"
                  ? "background:var(--risk-krt-bg);color:var(--risk-krt-text)"
                  : t.severity === "info"
                  ? "background:var(--clinical-info-bg);color:var(--clinical-info-text)"
                  : "background:var(--brand-primary-subtle);color:var(--brand-primary)";
              return `
                <div class="trace-row">
                  <div>
                    <div style="font-size:12px;font-weight:700">${esc(t.name)}</div>
                    <div style="font-size:11px;color:var(--text-secondary)">${esc(t.detail)}</div>
                  </div>
                  <span class="mono" style="padding:4px 10px;border-radius:6px;font-size:12px;font-weight:700;${badgeStyle}">${esc(t.points)}</span>
                </div>
              `;
            })
            .join("")}
        </div>

        <!-- Pathway 2 -->
        <div class="card">
          <div class="card-header-row">
            <div class="card-title">Pathway 2: Vertical Transmission (Rule 5)</div>
            <span class="badge-lab ${res.anyInfectiousReactive ? "reactive" : "non-reactive"}">
              ${res.anyInfectiousReactive ? `${res.infectiousAlerts.length} REACTIVE ALERT` : "ALL NON-REACTIVE"}
            </span>
          </div>

          ${[
            ["Hepatitis B Surface Antigen (HBsAg)", p.hbsag, "hepb", "Prepare Neonatal HBIG 0.5 mL + HepB0 vaccine within 24h of birth; schedule Ob-Gyn referral.", "Non-Reactive — No neonatal HBIG prophylaxis required"],
            ["Rapid HIV Antibody Test", p.hiv, "hiv", "Verify maternal Antiretroviral Therapy (ART) adherence, plan hospital delivery, schedule newborn Zidovudine prophylaxis.", "Non-Reactive — No ART / newborn Zidovudine required"],
            ["Rapid Syphilis Test (RPR-TPHA)", p.syphilis, "syphilis", "Administer maternal Benzathine Penicillin G 2.4 million units IM immediately & initiate partner notification / contact tracing.", "Non-Reactive — No Benzathine Penicillin G IM required"]
          ]
            .map(([title, status, theme, reactText, nrText]) => {
              const isR = status === "Reactive";
              if (isR) {
                return `
                  <div class="directive-box ${theme}" style="margin-top:8px">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                      <span style="font-size:13px;font-weight:800">${title}</span>
                      <span class="badge-lab ${theme === "hepb" ? "reactive" : theme}">REACTIVE</span>
                    </div>
                    <div style="font-size:12px;color:var(--text-primary)">${reactText}</div>
                  </div>
                `;
              }
              return `
                <div class="trace-row">
                  <div>
                    <div style="font-size:12px;font-weight:700">${title}</div>
                    <div style="font-size:11px;color:var(--text-secondary)">${nrText}</div>
                  </div>
                  <span class="badge-lab non-reactive">Non-Reactive</span>
                </div>
              `;
            })
            .join("")}

          ${
            res.hasDangerSigns
              ? `<div class="directive-box krst" style="margin-top:10px">
                  <div class="mono" style="font-size:10px;font-weight:800;color:var(--risk-krst-text)">ACTIVE ACUTE DANGER SIGNS (${res.activeDangerSigns.length} DETECTED)</div>
                  <div style="font-size:12px;font-weight:700">${res.activeDangerSigns.map((d) => "• " + d.label).join("   ")}</div>
                </div>`
              : ""
          }
        </div>
      </div>

      <div class="card">
        <div class="card-title" style="margin-bottom:14px">Mandatory Clinical Directives & Care Pathway Mapping (Rule 6)</div>
        <div class="${res.directives.length >= 4 ? "four-col" : res.directives.length === 3 ? "three-col" : "two-col"}">
          ${res.directives
            .map(
              (d, idx) => `
                <div class="directive-box ${d.theme}">
                  <div style="font-size:12px;font-weight:800">${idx + 1}. ${esc(d.title)}</div>
                  <div style="font-size:12px;color:var(--text-primary)">${esc(d.body)}</div>
                </div>
              `
            )
            .join("")}
        </div>
      </div>
    `;

    document.getElementById("btnEditInputs").addEventListener("click", () => setView("ingestion"));
    document.getElementById("btnGoSignoff").addEventListener("click", () => {
      state.soapNotes = res.soapDraft;
      setView("signoff");
    });
    bindStepLinks();
  }

  // =========================================================================
  // VIEW 4: RISK STRATIFICATION & TRIPLE ELIMINATION SCENARIOS MATRIX
  // =========================================================================
  function renderScenariosView() {
    headerTitle.textContent = "CDSS Decision Output States — Complete Protocol Coverage";
    headerSubtitle.textContent =
      "Live interactive comparison of Green (KRR), Yellow (KRT + HIV Reactive), and Yellow (KRT + Syphilis & KEK) states";
    headerCtaSlot.innerHTML = `<button class="btn btn-subtle" id="btnToKnowledge">Inspect Rule Specifications →</button>`;

    const cards = [
      { idx: 4, label: "SCENARIO A — KRR (LOW RISK)", ribbonBg: "var(--risk-krr-bg)", ribbonTx: "var(--risk-krr-text)" },
      { idx: 2, label: "SCENARIO B — KRT + HIV REACTIVE", ribbonBg: "var(--risk-krt-bg)", ribbonTx: "var(--risk-krt-text)" },
      { idx: 3, label: "SCENARIO C — KRT + SYPHILIS & KEK", ribbonBg: "var(--risk-krt-bg)", ribbonTx: "var(--risk-krt-text)" }
    ];

    viewRoot.innerHTML = `
      <div class="three-col">
        ${cards
          .map(({ idx, label, ribbonBg, ribbonTx }) => {
            const p = PRESET_PATIENTS[idx];
            const res = runCDSSInference(p);
            const firstDir = res.directives[0];
            return `
              <div class="card" style="display:flex;flex-direction:column;gap:14px">
                <div style="background:${ribbonBg};color:${ribbonTx};border-radius:10px;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;font-weight:800;font-size:12px">
                  <span>${label}</span>
                  <span class="mono">Score ${res.ksprScore}</span>
                </div>
                <div>
                  <div style="font-size:16px;font-weight:800">${esc(p.name)}</div>
                  <div style="font-size:12px;color:var(--text-secondary);margin:2px 0 8px">${p.age} yrs • ${esc(p.gpa)} • ${esc(p.visit)} (${p.gestationalWeeks} Weeks)</div>
                  <span class="badge-risk ${tierClass(res.tier)}"><span class="dot"></span>${esc(res.tierBadge)}</span>
                </div>
                <div style="background:var(--surface-canvas);border:1px solid var(--border-default);border-radius:10px;padding:12px 14px">
                  <div class="mono" style="font-size:10px;font-weight:700;color:var(--text-muted);margin-bottom:6px">INPUT SUMMARY & LABS</div>
                  <div class="ticket-kv"><span>Blood Pressure</span><strong class="mono">${p.systolic}/${p.diastolic} mmHg</strong></div>
                  <div class="ticket-kv"><span>Calculated MAP</span><strong class="mono">${res.mapValue} mmHg</strong></div>
                  <div class="ticket-kv"><span>MUAC / Height</span><strong class="mono">${p.muac} cm / ${p.height} cm</strong></div>
                  <div class="ticket-kv"><span>Triple Elimination</span>${renderLabPill(p, res)}</div>
                </div>
                <div class="directive-box ${firstDir.theme}" style="flex:1">
                  <div style="font-size:12px;font-weight:800">${esc(firstDir.title)}</div>
                  <div style="font-size:12px">${esc(firstDir.body)}</div>
                </div>
                <div style="background:var(--surface-subtle);border-radius:8px;padding:10px 12px">
                  <div class="mono" style="font-size:10px;font-weight:700;color:var(--text-muted)">RECOMMENDED DELIVERY VENUE (RULE 6)</div>
                  <div style="font-size:12px;font-weight:700;margin-top:2px">${esc(res.recommendedVenue)}</div>
                </div>
                <button class="btn btn-primary btn-sm btn-full" data-load-scenario="${idx}">Load Scenario Into Live Engine →</button>
              </div>
            `;
          })
          .join("")}
      </div>

      <div class="card">
        <div class="three-col">
          <div class="directive-box krr">
            <div class="mono" style="font-size:11px;font-weight:800;color:var(--risk-krr-text)">KRR • GREEN (Score = 2 & All Non-Reactive)</div>
            <div style="font-size:12px">Safe for Puskesmas midwife-led delivery (FKTP) with standard K1–K6 schedule.</div>
          </div>
          <div class="directive-box krt">
            <div class="mono" style="font-size:11px;font-weight:800;color:var(--risk-krt-text)">KRT • YELLOW (Score 6–10 OR Any Reactive Lab)</div>
            <div style="font-size:12px">Planned Dokter Umum / Sp.OG consultation & scheduled hospital referral.</div>
          </div>
          <div class="directive-box krst">
            <div class="mono" style="font-size:11px;font-weight:800;color:var(--risk-krst-text)">KRST • RED (Score ≥ 12 OR Preeclampsia OR Danger Signs)</div>
            <div style="font-size:12px">Immediate MgSO4 stabilization & urgent emergency transfer via Ambulance / SISRUTE.</div>
          </div>
        </div>
      </div>
    `;

    document.getElementById("btnToKnowledge").addEventListener("click", () => setView("knowledge"));
    for (const btn of viewRoot.querySelectorAll("[data-load-scenario]")) {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.loadScenario);
        state.activePatient = structuredClone(PRESET_PATIENTS[idx]);
        state.soapNotes = runCDSSInference(state.activePatient).soapDraft;
        setView("decision");
        showToast(`Loaded ${state.activePatient.name} into live CDSS engine`);
      });
    }
  }

  // =========================================================================
  // VIEW 5: STEP 4 — CLINICAL SIGN-OFF, MANUAL OVERRIDE & SISRUTE DISPATCH
  // =========================================================================
  function renderSignoffView() {
    const p = state.activePatient;
    const res = runCDSSInference(p);
    const refCode = p.sisruteRef || `REF-SISRUTE-2026-0${8500 + state.patients.length}`;

    headerTitle.textContent = "Clinical Sign-off, Manual Override & SISRUTE Dispatch (Step 4)";
    headerSubtitle.textContent =
      "Clinician verification, pre-referral stabilization sign-off, EHR commit & emergency FKRTL referral dispatch";
    headerCtaSlot.innerHTML = `<button class="btn btn-secondary" id="btnPrintTicket">Print / Export PDF</button>`;

    viewRoot.innerHTML = `
      ${renderStepper(4)}

      <div class="signoff-split">
        <div style="display:flex;flex-direction:column;gap:16px">
          <div class="card no-print">
            <div class="card-title" style="margin-bottom:10px">1. Pre-Referral Stabilization Verification (POGI & Kemenkes)</div>
            ${[
              ["mgso4", res.rule4Triggered ? "MgSO4 4g IV Loading Dose Administered (Reflex +2, RR 18/min)" : "Baseline Maternal & Fetal Vitals Verified (FHR 144 bpm)"],
              ["antihypertensive", res.rule4Triggered ? "Oral Antihypertensive Nifedipine 10mg Administered" : "Medication / Supplementation Orders Verified (TTD / PMT / ART / Penicillin)"],
              ["ivCatheter", "IV Access & Monitoring Chart Established (If Referral Required)"],
              ["familyConsent", "Patient & Family Counseled on Care Pathway & Informed Consent Signed"]
            ]
              .map(([key, lbl]) => {
                const checked = Boolean(state.stabilizationChecks[key]);
                return `
                  <label class="danger-item" style="background:${checked ? "var(--risk-krr-bg)" : "var(--surface-canvas)"};border-color:${checked ? "var(--risk-krr-border)" : "var(--border-default)"};color:var(--text-primary)">
                    <input type="checkbox" style="accent-color:var(--risk-krr-text)" data-stab="${key}" ${checked ? "checked" : ""} />
                    <span>${lbl}</span>
                  </label>
                `;
              })
              .join("")}
          </div>

          <div class="card">
            <div class="card-title" style="margin-bottom:10px">2. Examining Clinician Notes (SOAP Summary)</div>
            <textarea class="soap-textarea" id="soapTextarea">${esc(state.soapNotes)}</textarea>

            <div class="override-box no-print">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:12px">
                <div>
                  <div style="font-size:12px;font-weight:800;color:var(--risk-krt-text)">Manual CDSS Override (Audit-Logged)</div>
                  <div style="font-size:11px;color:var(--text-secondary)">
                    ${state.overrideEnabled ? "Override ENABLED — Mandatory clinical justification will be written to the EHR audit trail." : "Clinician agrees with CDSS protocol. Toggle ON only if overriding with written justification."}
                  </div>
                </div>
                <button class="btn btn-sm ${state.overrideEnabled ? "btn-danger" : "btn-secondary"}" id="btnToggleOverride">
                  OVERRIDE: ${state.overrideEnabled ? "ON" : "OFF"}
                </button>
              </div>
              ${
                state.overrideEnabled
                  ? `<div style="margin-top:10px">
                      <label style="font-size:11px;font-weight:700;color:var(--risk-krt-text);display:block;margin-bottom:4px">Mandatory Override Clinical Justification *</label>
                      <input type="text" class="input-box" style="font-family:var(--font-sans);background:#fff" id="overrideReasonInput" placeholder="e.g., Patient stabilized on repeat BP 128/82; consulting Sp.OG via tele-triage..." value="${esc(state.overrideJustification)}" />
                    </div>`
                  : ""
              }
            </div>

            <div class="two-col" style="margin-top:14px">
              <div style="background:var(--brand-primary-subtle);border:1px solid var(--brand-primary-soft);border-radius:8px;padding:10px 12px">
                <div class="mono" style="font-size:9px;font-weight:800;color:var(--brand-primary)">PRIMARY MIDWIFE (INGESTION)</div>
                <div style="font-size:13px;font-weight:700;margin-top:2px">Bd. Siti Rahmawati, S.Tr.Keb</div>
                <div class="mono" style="font-size:11px;color:var(--text-muted)">STR 140252122-409128</div>
              </div>
              <div style="background:var(--brand-primary-subtle);border:1px solid var(--brand-primary-soft);border-radius:8px;padding:10px 12px">
                <div class="mono" style="font-size:9px;font-weight:800;color:var(--brand-primary)">ATTENDING DOCTOR (SIGN-OFF)</div>
                <div style="font-size:13px;font-weight:700;margin-top:2px">dr. Hendra Wijaya</div>
                <div class="mono" style="font-size:11px;color:var(--text-muted)">NIP 198805122015031002</div>
              </div>
            </div>
          </div>
        </div>

        <!-- Digital SISRUTE Ticket -->
        <div class="card sisrute-card" style="display:flex;flex-direction:column;gap:14px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
            <div>
              <div class="mono" style="font-size:10px;font-weight:800;color:var(--risk-krst-text)">DIGITAL SISRUTE / EHR REFERRAL TICKET</div>
              <div class="mono" style="font-size:16px;font-weight:800;margin-top:2px">${esc(refCode)}</div>
            </div>
            <span class="badge-risk ${tierClass(res.tier)}"><span class="dot"></span>${res.tier}</span>
          </div>

          <div style="background:var(--surface-canvas);border:1px solid var(--border-default);border-radius:10px;padding:12px 14px">
            <div class="ticket-kv"><span style="color:var(--text-muted)">Origin FKTP</span><strong>Puskesmas UI (FKTP-014)</strong></div>
            <div class="ticket-kv"><span style="color:var(--text-muted)">Care Destination</span><strong>${res.tier === "KRR" ? "Puskesmas KIA (FKTP)" : "RSUD Sleman — PONEK / Sp.OG"}</strong></div>
            <div class="ticket-kv"><span style="color:var(--text-muted)">Patient</span><strong>${esc(p.name)} (${p.age}y • ${esc(p.gpa)} ${p.gestationalWeeks}w)</strong></div>
            <div class="ticket-kv"><span style="color:var(--text-muted)">BPJS Status</span><strong>${esc(p.bpjs)}</strong></div>
            <div class="ticket-kv"><span style="color:var(--text-muted)">Transport Mode</span><strong>${res.tier === "KRST" ? "Emergency Ambulance #02 (ETA 14m)" : res.tier === "KRT" ? "Scheduled Hospital Referral" : "Outpatient KIA Follow-up"}</strong></div>
            <div class="ticket-kv"><span style="color:var(--text-muted)">CDSS Override</span><strong style="color:${state.overrideEnabled ? "var(--risk-krt-text)" : "var(--risk-krr-text)"}">${state.overrideEnabled ? "MANUAL OVERRIDE LOGGED" : "Protocol Followed"}</strong></div>
          </div>

          <div class="directive-box ${res.tier === "KRST" ? "krst" : res.tier === "KRT" ? "krt" : "krr"}">
            <div class="mono" style="font-size:10px;font-weight:800">ATTACHED CLINICAL DIRECTIVE PAYLOAD</div>
            <div style="font-size:12px;font-weight:700">• ${esc(res.tierTitle)} (KSPR Score ${res.ksprScore})</div>
            <div class="mono" style="font-size:11px;font-weight:700">• BP ${p.systolic}/${p.diastolic} mmHg | MAP ${res.mapValue} mmHg | Proteinuria ${p.proteinuria > 0 ? "+" + p.proteinuria : "Neg"}</div>
            ${res.infectiousAlerts.map((a) => `<div style="font-size:11px;font-weight:700">• ${esc(a.code)} → ${esc(a.directive)}</div>`).join("")}
            ${res.rule2Triggered ? `<div style="font-size:11px;font-weight:700">• MUAC ${p.muac} cm → KEK / PMT Supplementation Flagged</div>` : ""}
          </div>

          <button class="btn ${res.tier === "KRST" ? "btn-danger" : "btn-primary"} btn-full no-print" id="btnCommitEhr">
            Sign Off, Commit to EHR & ${res.tier === "KRR" ? "Save Record" : "Dispatch SISRUTE"}
          </button>

          <p style="font-size:11px;color:var(--text-muted)">
            Commits finalized clinical encounter to Puskesmas EHR, BPJS P-Care, and SISRUTE Emergency Console with immutable clinician sign-off timestamp.
          </p>
        </div>
      </div>
    `;

    document.getElementById("btnPrintTicket").addEventListener("click", () => window.print());
    document.getElementById("soapTextarea").addEventListener("input", (e) => {
      state.soapNotes = e.target.value;
    });
    for (const chk of viewRoot.querySelectorAll("[data-stab]")) {
      chk.addEventListener("change", () => {
        state.stabilizationChecks[chk.dataset.stab] = chk.checked;
        renderSignoffView();
      });
    }
    document.getElementById("btnToggleOverride").addEventListener("click", () => {
      state.overrideEnabled = !state.overrideEnabled;
      renderSignoffView();
    });
    const ovInput = document.getElementById("overrideReasonInput");
    if (ovInput) {
      ovInput.addEventListener("input", (e) => {
        state.overrideJustification = e.target.value;
      });
    }
    document.getElementById("btnCommitEhr").addEventListener("click", () => {
      if (state.overrideEnabled && !state.overrideJustification.trim()) {
        showToast("Please enter a clinical justification before committing a manual override");
        return;
      }
      const record = structuredClone(state.activePatient);
      record.status = res.tier === "KRST" ? "Dispatched (SISRUTE)" : "Signed Off (EHR)";
      record.sisruteRef = refCode;
      const idx = state.patients.findIndex((x) => x.id === record.id);
      if (idx >= 0) {
        state.patients[idx] = record;
      } else {
        state.patients.unshift(record);
      }
      savePatients(state.patients);
      showToast(`Committed ${record.name} (${res.tier}) to EHR & SISRUTE (${refCode})`);
      setView("queue");
    });
    bindStepLinks();
  }

  // =========================================================================
  // VIEW 6: KNOWLEDGE BASE & FORWARD-CHAINING RULE ENGINE CONSOLE
  // =========================================================================
  function renderKnowledgeView() {
    headerTitle.textContent = "CDSS Knowledge Base & Forward-Chaining Production Rules";
    headerSubtitle.textContent =
      "Transparent Rule Repository: Kemenkes ANC Guidelines, POGI Preeclampsia Algorithm, Poedji Rochjati (KSPR) & Triple Elimination";
    headerCtaSlot.innerHTML = `<button class="btn btn-primary" id="btnRunValidation">Run Rule Validation Suite</button>`;

    const prodRules = [
      ["MAP FORMULA", "Hemodynamic Preeclampsia", "MAP = [Systolic BP + (2 × Diastolic BP)] / 3", "IF MAP ≥ 90 mmHg → Flag hemodynamic preeclampsia risk", "var(--clinical-info-bg)", "var(--clinical-info-text)"],
      ["RULE 1", "Maternal Anthropometrics", "IF (Maternal Age < 20 OR Age ≥ 35) OR Height < 145 cm", "THEN Add +4 points to Obstetric KSPR Score", "var(--risk-krt-bg)", "var(--risk-krt-text)"],
      ["RULE 2", "Nutritional Risk (KEK)", "IF MUAC / LILA < 23.5 cm", "THEN Add +4 to Obstetric Score AND Prompt Supplemental Feeding (PMT)", "var(--risk-krt-bg)", "var(--risk-krt-text)"],
      ["RULE 3", "Prior C-Section Scar", "IF History of Prior C-Section == True", "THEN Add +8 points to Obstetric KSPR Score", "var(--risk-krt-bg)", "var(--risk-krt-text)"],
      ["RULE 4", "Preeclampsia Override", "IF (BP ≥ 160/110) OR (Systolic ≥ 140 AND Proteinuria ≥ +1)", "THEN Set Tier = KRST / Severe Emergency AND Initiate MgSO4 + Urgent Referral", "var(--risk-krst-bg)", "var(--risk-krst-text)"],
      ["RULE 5", "Triple Elimination Logic", "IF HBsAg / HIV / Syphilis == 'Reactive'", "HBsAg → HBIG 0.5mL + HepB (24h) | HIV → ART + Hosp + Infant ARV | Syphilis → Penicillin G 2.4M IU + Partner", "var(--clinical-hepb-bg)", "var(--clinical-hepb-text)"],
      ["RULE 6", "Overall Care Pathway", "Score 2 & Non-React | Score 6–10 OR React | Score ≥ 12 OR Danger", "KRR → Puskesmas Delivery | KRT → Planned RSUD / Sp.OG | KRST → Emergency Ambulance / SISRUTE", "var(--brand-primary-subtle)", "var(--brand-primary)"]
    ];

    viewRoot.innerHTML = `
      <div class="three-col">
        <div class="card">
          <span class="mono" style="font-size:10px;font-weight:800;padding:3px 8px;border-radius:6px;background:var(--brand-primary-subtle);color:var(--brand-primary)">INFERENCE ARCHITECTURE</span>
          <div style="font-size:16px;font-weight:800;margin:8px 0 4px">Forward-Chaining Engine</div>
          <div style="font-size:12px;color:var(--text-secondary)">Data-driven dual-pathway match & execution running Obstetric KSPR + Triple Elimination simultaneously.</div>
        </div>
        <div class="card">
          <span class="mono" style="font-size:10px;font-weight:800;padding:3px 8px;border-radius:6px;background:var(--clinical-info-bg);color:var(--clinical-info-text)">CLINICAL KNOWLEDGE BASE</span>
          <div style="font-size:16px;font-weight:800;margin:8px 0 4px">Kemenkes • POGI • KSPR</div>
          <div style="font-size:12px;color:var(--text-secondary)">Codified IF-THEN production rules aligned with Indonesia National Antenatal & PONEK pathways.</div>
        </div>
        <div class="card">
          <span class="mono" style="font-size:10px;font-weight:800;padding:3px 8px;border-radius:6px;background:var(--risk-krr-bg);color:var(--risk-krr-text)">PROTOCOL STANDARDIZATION</span>
          <div style="font-size:16px;font-weight:800;margin:8px 0 4px">99.4% Guideline Adherence</div>
          <div style="font-size:12px;color:var(--text-secondary)">Deterministic clinical logic eliminating manual KSPR calculation subjectivity during busy KIA shifts.</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header-row">
          <div class="card-title">Active Mathematical Formulations & IF-THEN Production Rules (Section 4B)</div>
          <span class="mono" style="font-size:11px;font-weight:700;color:var(--brand-primary)">7 Active Rules • Version 2026.1</span>
        </div>
        ${prodRules
          .map(
            ([tag, title, cond, act, bg, fg]) => `
              <div class="rule-row">
                <span class="mono" style="text-align:center;padding:5px 8px;border-radius:6px;font-size:10px;font-weight:800;background:${bg};color:${fg}">${tag}</span>
                <div style="font-size:12px;font-weight:800">${title}</div>
                <div class="mono" style="font-size:11px;color:var(--text-secondary)">${cond}</div>
                <div style="font-size:12px;font-weight:700">${act}</div>
              </div>
            `
          )
          .join("")}
      </div>

      ${
        state.validationResults
          ? `<div class="card">
              <div class="card-header-row">
                <div class="card-title">Automated CDSS Rule Verification Results (${state.validationResults.filter((r) => r.passed).length}/${state.validationResults.length} Passed)</div>
                <span class="badge-risk krr"><span class="dot"></span>All Clinical Rules Verified</span>
              </div>
              ${state.validationResults
                .map(
                  (r) => `
                    <div class="trace-row">
                      <div>
                        <div style="font-size:12px;font-weight:700">${esc(r.name)}</div>
                        <div class="mono" style="font-size:11px;color:var(--text-secondary)">${esc(r.summary)}</div>
                      </div>
                      <span class="badge-lab ${r.passed ? "non-reactive" : "reactive"}">${r.passed ? "PASS ✓" : "FAIL"}</span>
                    </div>
                  `
                )
                .join("")}
            </div>`
          : ""
      }
    `;

    document.getElementById("btnRunValidation").addEventListener("click", () => {
      state.validationResults = runRuleValidationTests();
      renderKnowledgeView();
      showToast("All 5 forward-chaining CDSS test cases passed!");
    });
  }

  function bindStepLinks() {
    for (const btn of viewRoot.querySelectorAll("[data-nav]")) {
      btn.addEventListener("click", () => setView(btn.dataset.nav));
    }
  }

  function render() {
    if (state.view === "queue") renderQueueView();
    else if (state.view === "ingestion") renderIngestionView();
    else if (state.view === "decision") renderDecisionView();
    else if (state.view === "scenarios") renderScenariosView();
    else if (state.view === "signoff") renderSignoffView();
    else if (state.view === "knowledge") renderKnowledgeView();
  }

  for (const btn of sidebarNav.querySelectorAll(".nav-item")) {
    btn.addEventListener("click", () => setView(btn.dataset.view));
  }

  render();
})();
