/**
 * SmartMaternal-FKTP — Forward-Chaining Clinical Decision Support Engine
 * Aligned with:
 * - Poedji Rochjati Score Card (KSPR)
 * - POGI Preeclampsia Screening & Stabilization Algorithm
 * - Indonesian Ministry of Health (Kemenkes) National Triple Elimination Protocol (HIV, Syphilis, Hepatitis B)
 */

(function (global) {
  "use strict";

  const DANGER_SIGN_LABELS = {
    headache: "Severe persistent headache (frontal / occipital)",
    blurredVision: "Blurred vision / scotoma",
    epigastricPain: "Epigastric or right upper quadrant pain",
    vaginalBleeding: "Active vaginal bleeding",
    prom: "Premature rupture of membranes (PROM / KPD)"
  };

  /**
   * Executes the dual-pathway forward-chaining inference engine on a maternal encounter.
   * @param {Object} input - Structured clinical encounter input
   * @returns {Object} Consolidated CDSS output with rule traces, risk tier, alerts, and directives
   */
  function runCDSSInference(input) {
    const age = Number(input.age) || 0;
    const gestationalWeeks = Number(input.gestationalWeeks) || 0;
    const height = Number(input.height) || 0;
    const muac = Number(input.muac) || 0;
    const priorCSection = Boolean(input.priorCSection);
    const systolic = Number(input.systolic) || 0;
    const diastolic = Number(input.diastolic) || 0;
    const proteinuria = Number(input.proteinuria) || 0; // 0 = Negative, 1 = +1, 2 = +2, 3 = +3
    const hemoglobin = Number(input.hemoglobin) || 0;

    const hiv = input.hiv === "Reactive" ? "Reactive" : "Non-Reactive";
    const syphilis = input.syphilis === "Reactive" ? "Reactive" : "Non-Reactive";
    const hbsag = input.hbsag === "Reactive" ? "Reactive" : "Non-Reactive";

    const dangerSigns = input.dangerSigns || {};
    const activeDangerSigns = Object.keys(DANGER_SIGN_LABELS)
      .filter((k) => Boolean(dangerSigns[k]))
      .map((k) => ({ key: k, label: DANGER_SIGN_LABELS[k] }));

    // Mathematical Formulation: Mean Arterial Pressure (MAP)
    const mapValue = Number(((systolic + 2 * diastolic) / 3).toFixed(1));
    const mapRisk = mapValue >= 90;

    // Pathway 1: Obstetric Physical & Physiological Scoring (KSPR + POGI)
    let ksprScore = 2; // Baseline KSPR score for all pregnancies
    const obstetricTrace = [
      {
        ruleId: "BASE",
        name: "Base Antenatal Score (All Pregnancies)",
        detail: "Default Poedji Rochjati (KSPR) baseline risk score",
        points: "+2",
        triggered: true,
        severity: "neutral"
      }
    ];

    // Rule 1: Maternal Anthropometrics
    const ageRisk = age > 0 && (age < 20 || age >= 35);
    const heightRisk = height > 0 && height < 145;
    const rule1Triggered = ageRisk || heightRisk;
    if (rule1Triggered) {
      ksprScore += 4;
      const reasons = [];
      if (age < 20) reasons.push(`Age ${age} yrs (<20)`);
      if (age >= 35) reasons.push(`Age ${age} yrs (≥35)`);
      if (heightRisk) reasons.push(`Height ${height} cm (<145 cm)`);
      obstetricTrace.push({
        ruleId: "RULE 1",
        name: "Rule 1: Maternal Anthropometrics",
        detail: reasons.join(" & "),
        points: "+4",
        triggered: true,
        severity: "warning"
      });
    }

    // Rule 2: Nutritional Risk (KEK / CED)
    const rule2Triggered = muac > 0 && muac < 23.5;
    if (rule2Triggered) {
      ksprScore += 4;
      obstetricTrace.push({
        ruleId: "RULE 2",
        name: "Rule 2: Nutritional Risk (KEK / CED)",
        detail: `MUAC / LILA ${muac} cm (<23.5 cm) → Prompt PMT Supplemental Feeding`,
        points: "+4",
        triggered: true,
        severity: "warning"
      });
    }

    // Rule 3: Prior C-Section Scar
    const rule3Triggered = priorCSection;
    if (rule3Triggered) {
      ksprScore += 8;
      obstetricTrace.push({
        ruleId: "RULE 3",
        name: "Rule 3: Prior C-Section Scar",
        detail: "History of Prior C-Section = True (Uterine scar risk)",
        points: "+8",
        triggered: true,
        severity: "danger"
      });
    }

    // Rule 4: Preeclampsia Emergency Override (POGI)
    const severeBP = systolic >= 160 || diastolic >= 110;
    const preeclampsiaWithProtein = systolic >= 140 && proteinuria >= 1;
    const rule4Triggered = severeBP || preeclampsiaWithProtein;

    if (rule4Triggered) {
      const protLabel = proteinuria > 0 ? `Proteinuria +${proteinuria}` : "Proteinuria Negative";
      obstetricTrace.push({
        ruleId: "RULE 4",
        name: "Rule 4: Preeclampsia Emergency Override",
        detail: `BP ${systolic}/${diastolic} mmHg (MAP ${mapValue} mmHg) • ${protLabel}`,
        points: "KRST!",
        triggered: true,
        severity: "critical"
      });
    } else if (mapRisk) {
      obstetricTrace.push({
        ruleId: "MAP",
        name: "MAP Hemodynamic Preeclampsia Watch",
        detail: `MAP ${mapValue} mmHg (≥90 mmHg) — Close BP & urine protein monitoring`,
        points: "FLAG",
        triggered: true,
        severity: "info"
      });
    }

    // Pathway 2: Vertical Transmission Evaluation (Rule 5 — Triple Elimination)
    const infectiousAlerts = [];
    if (hbsag === "Reactive") {
      infectiousAlerts.push({
        pathogen: "Hepatitis B (HBsAg)",
        code: "HBsAg REACTIVE",
        theme: "hepb",
        shortTag: "HBsAg +",
        directive:
          "Prepare Neonatal Hepatitis B Immunoglobulin (HBIG 0.5 mL) + HepB0 vaccine within 24 hours of birth; schedule Ob-Gyn hospital referral and attach cold-chain flag."
      });
    }
    if (hiv === "Reactive") {
      infectiousAlerts.push({
        pathogen: "Human Immunodeficiency Virus (HIV)",
        code: "HIV REACTIVE",
        theme: "hiv",
        shortTag: "HIV +",
        directive:
          "Verify maternal Antiretroviral Therapy (ART) adherence and viral load suppression; plan hospital delivery (RSUD / Sp.OG) and schedule newborn Zidovudine prophylaxis."
      });
    }
    if (syphilis === "Reactive") {
      infectiousAlerts.push({
        pathogen: "Syphilis (RPR-TPHA)",
        code: "SYPHILIS REACTIVE",
        theme: "syphilis",
        shortTag: "Syphilis +",
        directive:
          "Prompt maternal Benzathine Penicillin G 2.4 million units IM administration immediately and initiate partner notification & contact tracing."
      });
    }

    const anyInfectiousReactive = infectiousAlerts.length > 0;
    const hasDangerSigns = activeDangerSigns.length > 0;

    // Rule 6: Overall Care Pathway Mapping
    let tier = "KRR"; // Green
    let tierTitle = "KRR — Low Risk";
    let tierBadge = `KRR • Score ${ksprScore}`;
    let headlineAction = "Safe for Midwife-led Delivery at Puskesmas (FKTP)";
    let pathwayShort = "Puskesmas Midwife";
    let recommendedVenue = "Puskesmas UI (FKTP-014) — Midwife-led Delivery & Routine K1–K6 ANC";

    if (ksprScore >= 12 || rule4Triggered || hasDangerSigns) {
      tier = "KRST";
      tierTitle = "KRST — Very High Risk / Obstetric Emergency";
      tierBadge = `KRST • Score ${ksprScore}`;
      headlineAction = rule4Triggered
        ? "Immediate Stabilization (MgSO4) & Urgent Transfer via Ambulance / SISRUTE"
        : "Immediate Clinical Stabilization & Urgent Emergency Transfer via Ambulance / SISRUTE";
      pathwayShort = rule4Triggered ? "MgSO4 + SISRUTE" : "Urgent SISRUTE";
      recommendedVenue = "RSUD Sleman — PONEK IGD Maternal / Sp.OG (Emergency Ambulance & SISRUTE)";
    } else if ((ksprScore >= 6 && ksprScore <= 10) || anyInfectiousReactive) {
      tier = "KRT";
      tierTitle = "KRT — High Risk Pregnancy";
      tierBadge = `KRT • Score ${ksprScore}`;
      headlineAction = "Planned Doctor Consultation (Dokter Umum / Sp.OG) & Scheduled Hospital Referral";
      pathwayShort = anyInfectiousReactive
        ? hbsag === "Reactive"
          ? "HBIG + Sp.OG Plan"
          : hiv === "Reactive"
          ? "ART + Hosp. Plan"
          : "Penicillin G 2.4M"
        : "Scheduled Sp.OG";
      recommendedVenue = "Planned Hospital Referral (RSUD / Sp.OG) — Co-managed with Puskesmas Dokter Umum";
    }

    // Build consolidated actionable directives
    const directives = [];

    if (rule4Triggered) {
      directives.push({
        title: "Preeclampsia Stabilization Protocol (POGI)",
        theme: "krst",
        body: "Administer MgSO4 4g IV loading dose + oral antihypertensive (Nifedipine 10mg). Monitor patellar reflex, respiratory rate ≥16/min, and urine output ≥30 mL/h prior to transfer."
      });
    }

    if (hasDangerSigns) {
      directives.push({
        title: `Acute Danger Signs (${activeDangerSigns.length} Active)`,
        theme: "krst",
        body: `Detected: ${activeDangerSigns.map((d) => d.label).join("; ")}. Escalate immediately to Dokter Umum & initiate emergency pre-referral stabilization.`
      });
    }

    for (const inf of infectiousAlerts) {
      directives.push({
        title: `${inf.pathogen} Protocol (Rule 5)`,
        theme: inf.theme,
        body: inf.directive
      });
    }

    if (rule2Triggered) {
      directives.push({
        title: "Nutritional Intervention — KEK / PMT (Rule 2)",
        theme: "krt",
        body: `MUAC ${muac} cm (<23.5 cm): Flag Chronic Energy Deficiency (CED / KEK) and prescribe PMT Ibu Hamil dietary supplementation with monthly LILA follow-up.`
      });
    }

    if (hemoglobin > 0 && hemoglobin < 11) {
      directives.push({
        title: "Maternal Anemia Management",
        theme: "krt",
        body: `Hemoglobin ${hemoglobin} g/dL (<11.0 g/dL): Intensify oral iron (TTD) + folic acid therapy and schedule repeat Hb check in 4 weeks.`
      });
    }

    if (tier === "KRR" && directives.length === 0) {
      directives.push({
        title: "Routine Antenatal Care (K1–K6)",
        theme: "krr",
        body: "No obstetric risk factors or vertical transmission alerts detected. Continue standard iron/folic acid supplementation, birth preparedness counseling, and next scheduled ANC visit."
      });
    }

    directives.push({
      title: "Care Pathway Routing (Rule 6)",
      theme: tier === "KRST" ? "info" : tier === "KRT" ? "krt" : "krr",
      body: `Recommended Venue: ${recommendedVenue}.`
    });

    // Build default SOAP note draft for Step 4
    const protText = proteinuria > 0 ? `+${proteinuria}` : "Negative";
    const labSummary =
      infectiousAlerts.length > 0
        ? infectiousAlerts.map((i) => i.code).join(", ")
        : "Triple Elimination All Non-Reactive";
    const dangerText =
      activeDangerSigns.length > 0
        ? activeDangerSigns.map((d) => d.label.split(" (")[0]).join(", ")
        : "No acute danger signs reported";

    const soapDraft =
      `S: ${dangerText}. ` +
      `O: Age ${age}y, ${input.gpa || "G1P0A0"} ${gestationalWeeks}w, Height ${height}cm, MUAC ${muac}cm, BP ${systolic}/${diastolic} mmHg (MAP ${mapValue} mmHg), Urine Protein ${protText}, Hb ${hemoglobin} g/dL, ${labSummary}. ` +
      `A: ${tierTitle} (KSPR Score ${ksprScore}${rule4Triggered ? ", Severe Preeclampsia Override" : ""}). ` +
      `P: ${headlineAction}. ${infectiousAlerts.map((i) => i.directive).join(" ")}`.trim();

    return {
      ksprScore,
      mapValue,
      mapRisk,
      tier,
      tierTitle,
      tierBadge,
      headlineAction,
      pathwayShort,
      recommendedVenue,
      rule1Triggered,
      rule2Triggered,
      rule3Triggered,
      rule4Triggered,
      anyInfectiousReactive,
      hasDangerSigns,
      activeDangerSigns,
      obstetricTrace,
      infectiousAlerts,
      directives,
      soapDraft
    };
  }

  // Realistic pre-loaded Puskesmas UI (FKTP-014) KIA Patient Encounters
  const PRESET_PATIENTS = [
    {
      id: "RM-2026-04192",
      name: "Ny. Sari Wulandari",
      nik: "3404075204890003",
      bpjs: "BPJS Kelas II Active",
      visit: "K5",
      age: 37,
      gestationalWeeks: 34,
      gpa: "G3P2A0",
      height: 143,
      muac: 22.4,
      priorCSection: true,
      priorComplications: "Gestational Hypertension (2022)",
      systolic: 164,
      diastolic: 112,
      proteinuria: 2,
      hemoglobin: 10.8,
      hiv: "Non-Reactive",
      syphilis: "Non-Reactive",
      hbsag: "Reactive",
      dangerSigns: {
        headache: true,
        blurredVision: true,
        epigastricPain: false,
        vaginalBleeding: false,
        prom: false
      },
      status: "Pending Sign-off",
      sisruteRef: "REF-SISRUTE-2026-08492"
    },
    {
      id: "RM-2026-04195",
      name: "Ny. Dewi Lestari",
      nik: "3404076108980001",
      bpjs: "BPJS PBI Active",
      visit: "K4",
      age: 28,
      gestationalWeeks: 28,
      gpa: "G2P1A0",
      height: 152,
      muac: 24.5,
      priorCSection: true,
      priorComplications: "Prior C-Section (CPD)",
      systolic: 126,
      diastolic: 82,
      proteinuria: 0,
      hemoglobin: 11.6,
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
      status: "Scheduled Sp.OG",
      sisruteRef: "REF-SISRUTE-2026-08488"
    },
    {
      id: "RM-2026-04198",
      name: "Ny. Ratna Kusuma",
      nik: "3404074411950002",
      bpjs: "BPJS Kelas I Active",
      visit: "K4",
      age: 31,
      gestationalWeeks: 32,
      gpa: "G2P1A0",
      height: 154,
      muac: 25.2,
      priorCSection: true,
      priorComplications: "None",
      systolic: 120,
      diastolic: 78,
      proteinuria: 0,
      hemoglobin: 11.4,
      hiv: "Reactive",
      syphilis: "Non-Reactive",
      hbsag: "Non-Reactive",
      dangerSigns: {
        headache: false,
        blurredVision: false,
        epigastricPain: false,
        vaginalBleeding: false,
        prom: false
      },
      status: "ART Verified • Hosp Plan",
      sisruteRef: "REF-SISRUTE-2026-08490"
    },
    {
      id: "RM-2026-04201",
      name: "Ny. Rina Marlina",
      nik: "3404075902070004",
      bpjs: "BPJS PBI Active",
      visit: "K3",
      age: 19,
      gestationalWeeks: 26,
      gpa: "G1P0A0",
      height: 151,
      muac: 22.8,
      priorCSection: false,
      priorComplications: "None",
      systolic: 118,
      diastolic: 76,
      proteinuria: 0,
      hemoglobin: 10.6,
      hiv: "Non-Reactive",
      syphilis: "Reactive",
      hbsag: "Non-Reactive",
      dangerSigns: {
        headache: false,
        blurredVision: false,
        epigastricPain: false,
        vaginalBleeding: false,
        prom: false
      },
      status: "Penicillin G Ordered",
      sisruteRef: "REF-SISRUTE-2026-08491"
    },
    {
      id: "RM-2026-04204",
      name: "Ny. Putri Handayani",
      nik: "3404076506020001",
      bpjs: "BPJS Kelas II Active",
      visit: "K2",
      age: 24,
      gestationalWeeks: 20,
      gpa: "G1P0A0",
      height: 156,
      muac: 26.0,
      priorCSection: false,
      priorComplications: "None",
      systolic: 115,
      diastolic: 75,
      proteinuria: 0,
      hemoglobin: 12.4,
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
      status: "Signed Off (EHR)",
      sisruteRef: null
    },
    {
      id: "RM-2026-04207",
      name: "Ny. Ani Suryani",
      nik: "3404074809000005",
      bpjs: "BPJS Kelas III Active",
      visit: "K3",
      age: 26,
      gestationalWeeks: 24,
      gpa: "G2P1A0",
      height: 155,
      muac: 25.8,
      priorCSection: false,
      priorComplications: "None",
      systolic: 112,
      diastolic: 72,
      proteinuria: 0,
      hemoglobin: 12.1,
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
      status: "Signed Off (EHR)",
      sisruteRef: null
    }
  ];

  // Built-in unit test suite for Knowledge Base Rule Validation Console
  function runRuleValidationTests() {
    const cases = [
      {
        name: "TC-01: Normal KRR Low Risk (Score 2, All Non-Reactive)",
        input: { age: 24, gestationalWeeks: 20, height: 156, muac: 26, priorCSection: false, systolic: 115, diastolic: 75, proteinuria: 0, hemoglobin: 12.4, hiv: "Non-Reactive", syphilis: "Non-Reactive", hbsag: "Non-Reactive", dangerSigns: {} },
        assert: (res) => res.tier === "KRR" && res.ksprScore === 2 && !res.mapRisk
      },
      {
        name: "TC-02: Rule 1 + Rule 2 (Age 19 < 20 & MUAC 22.8 < 23.5 → Score 10 KRT)",
        input: { age: 19, gestationalWeeks: 26, height: 150, muac: 22.8, priorCSection: false, systolic: 118, diastolic: 76, proteinuria: 0, hemoglobin: 11.2, hiv: "Non-Reactive", syphilis: "Non-Reactive", hbsag: "Non-Reactive", dangerSigns: {} },
        assert: (res) => res.tier === "KRT" && res.ksprScore === 10 && res.rule1Triggered && res.rule2Triggered
      },
      {
        name: "TC-03: Rule 4 Severe Preeclampsia Override (BP 144/92 + Proteinuria +1 → KRST)",
        input: { age: 27, gestationalWeeks: 33, height: 155, muac: 25, priorCSection: false, systolic: 144, diastolic: 92, proteinuria: 1, hemoglobin: 11.8, hiv: "Non-Reactive", syphilis: "Non-Reactive", hbsag: "Non-Reactive", dangerSigns: {} },
        assert: (res) => res.tier === "KRST" && res.rule4Triggered && res.mapRisk
      },
      {
        name: "TC-04: Rule 5 Triple Elimination Elevation (Score 2 + HIV Reactive → KRT Hospital Plan)",
        input: { age: 25, gestationalWeeks: 22, height: 158, muac: 25.5, priorCSection: false, systolic: 116, diastolic: 74, proteinuria: 0, hemoglobin: 12.0, hiv: "Reactive", syphilis: "Non-Reactive", hbsag: "Non-Reactive", dangerSigns: {} },
        assert: (res) => res.tier === "KRT" && res.infectiousAlerts.length === 1 && res.infectiousAlerts[0].theme === "hiv"
      },
      {
        name: "TC-05: Full Emergency Case (Prior CS + Age 37 + MUAC 22.4 + BP 164/112 + HBsAg+ → KRST Score 18)",
        input: PRESET_PATIENTS[0],
        assert: (res) => res.tier === "KRST" && res.ksprScore === 18 && res.rule4Triggered && res.infectiousAlerts[0].theme === "hepb" && res.mapValue === 129.3
      }
    ];

    return cases.map((tc) => {
      const output = runCDSSInference(tc.input);
      return {
        name: tc.name,
        passed: tc.assert(output),
        summary: `Tier=${output.tier}, KSPR=${output.ksprScore}, MAP=${output.mapValue} mmHg, Alerts=${output.infectiousAlerts.length}`
      };
    });
  }

  global.SmartMaternalEngine = {
    DANGER_SIGN_LABELS,
    PRESET_PATIENTS,
    runCDSSInference,
    runRuleValidationTests
  };
})(typeof window !== "undefined" ? window : globalThis);
