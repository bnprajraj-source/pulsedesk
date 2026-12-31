// Pure builders that turn PlatformState into the rich overview payloads the
// dashboard pages render. No I/O here — shared by real and demo modes.
import type {
  AireEvent,
  AireLearningOverview,
  AireOverview,
  BenchmarkEntry,
  BenchmarkOverview,
  CloudSyncOverview,
  ComplianceFramework,
  ComplianceOverview,
  CostOverview,
  Device,
  DeviceStats,
  MarketplaceOverview,
  MaturityDimension,
  MaturityOverview,
  MaturityResult,
  MspOverview,
  PatchingOverview,
  SecurityAssessment,
  SecurityEvent,
  SecurityOverview,
  Tenant,
  ZeroTrustPillar,
} from "../types/platform";
import {
  COMPLIANCE_FRAMEWORKS,
  INTEGRATION_CATALOG,
  MATURITY_DIMENSIONS,
  MATURITY_QUESTIONS,
} from "../constants/platform";
import type { PlatformContext, PlatformState } from "./model";
import {
  DAY_MS,
  HOUR_MS,
  avg,
  clamp,
  dayKey,
  monthKey,
  riskLevelFromScore,
  round,
  seeded,
  severityRank,
  sum,
} from "./utils";

// ---------------------------------------------------------------------------
// Devices
// ---------------------------------------------------------------------------

export function buildDeviceStats(devices: Device[]): DeviceStats {
  return {
    total: devices.length,
    online: devices.filter((d) => d.status === "Online").length,
    offline: devices.filter((d) => d.status === "Offline").length,
    at_risk: devices.filter((d) => d.status === "At risk").length,
    isolated: devices.filter((d) => d.status === "Isolated").length,
    compliant: devices.filter((d) => d.compliance_state === "Compliant").length,
    unmanaged: devices.filter((d) => d.management_state === "Unmanaged").length,
    avg_health: round(avg(devices.map((d) => d.health_score))),
    avg_risk: round(avg(devices.map((d) => d.risk_score))),
  };
}

// ---------------------------------------------------------------------------
// Security operations & assessment
// ---------------------------------------------------------------------------

function securityPostureScore(events: SecurityEvent[]): number {
  const open = events.filter((e) => e.status !== "Resolved" && e.status !== "False Positive");
  const penalty = sum(
    open.map((e) => (e.severity === "Critical" ? 9 : e.severity === "High" ? 5 : e.severity === "Medium" ? 2 : 1)),
  );
  return Math.round(clamp(100 - penalty));
}

const MITRE_TACTICS: Array<{ tactic: string; coverage: number; categories: string[] }> = [
  { tactic: "Initial Access", coverage: 84, categories: ["Phishing", "Policy Violation"] },
  { tactic: "Execution", coverage: 88, categories: ["Malware", "Privilege Escalation"] },
  { tactic: "Persistence", coverage: 72, categories: ["Anomaly"] },
  { tactic: "Privilege Escalation", coverage: 79, categories: ["Privilege Escalation"] },
  { tactic: "Defense Evasion", coverage: 74, categories: ["Malware"] },
  { tactic: "Credential Access", coverage: 91, categories: ["Brute Force", "Phishing"] },
  { tactic: "Discovery", coverage: 68, categories: ["Anomaly"] },
  { tactic: "Lateral Movement", coverage: 77, categories: ["Lateral Movement"] },
  { tactic: "Collection", coverage: 70, categories: ["Data Exfiltration", "Policy Violation"] },
  { tactic: "Exfiltration", coverage: 82, categories: ["Data Exfiltration"] },
  { tactic: "Command & Control", coverage: 86, categories: ["Malware", "Anomaly"] },
  { tactic: "Impact", coverage: 90, categories: ["Malware", "Data Exfiltration"] },
];

export function buildSecurityOverview(state: PlatformState, _ctx: PlatformContext, now: number): SecurityOverview {
  const events = [...state.securityEvents].sort((a, b) => new Date(b.detected_at).getTime() - new Date(a.detected_at).getTime());
  const open = events.filter((e) => e.status !== "Resolved" && e.status !== "False Positive");
  const containedOrResolved = events.filter((e) => e.status === "Contained" || e.status === "Resolved");
  const responseTimes = events.map((e) => e.response_time_seconds).filter((v): v is number => typeof v === "number");
  const posture = securityPostureScore(events);
  const devices = state.devices;
  const compliantShare = devices.length ? (devices.filter((d) => d.compliance_state === "Compliant").length / devices.length) * 100 : 0;
  const encryptedShare = devices.length ? (devices.filter((d) => d.encryption_enabled).length / devices.length) * 100 : 0;
  const isolated = devices.filter((d) => d.status === "Isolated").length;
  const openCritical = open.filter((e) => e.severity === "Critical").length;
  const coveredTactics = MITRE_TACTICS.filter((t) => t.coverage >= 80).length;

  const pillars: ZeroTrustPillar[] = [
    {
      id: "identity", name: "Identity", score: Math.round(clamp(posture * 0.9 + 8)), max_score: 100,
      status: "Pass", detail: "MFA enforced for 98% of privileged accounts; 2 legacy service accounts excluded.",
      checks: [{ name: "MFA enforcement", passed: true, detail: "98% of users" }, { name: "Conditional access policies", passed: true }, { name: "Legacy authentication blocked", passed: true }, { name: "Phishing-resistant MFA for admins", passed: false, detail: "Rollout 72% complete" }],
    },
    {
      id: "devices", name: "Devices", score: Math.round(clamp(avg(devices.map((d) => d.health_score)))), max_score: 100,
      status: "Pass", detail: `${devices.filter((d) => d.compliance_state === "Compliant").length} of ${devices.length} managed endpoints are compliant.`,
      checks: [{ name: "Disk encryption", passed: encryptedShare >= 85, detail: `${Math.round(encryptedShare)}% encrypted` }, { name: "EDR agent healthy", passed: devices.every((d) => d.antivirus_enabled) }, { name: "Device compliance", passed: compliantShare >= 85, detail: `${Math.round(compliantShare)}% compliant` }],
    },
    {
      id: "network", name: "Network", score: Math.round(clamp(82 - openCritical * 4 - (events.some((e) => e.category === "Data Exfiltration" && e.status !== "Resolved") ? 8 : 0))), max_score: 100,
      status: "Warning", detail: "Micro-segmentation in place for production; database VLAN DNS filtering under review.",
      checks: [{ name: "Network micro-segmentation", passed: true }, { name: "DNS filtering", passed: false, detail: "Tunnelling pattern under investigation" }, { name: "Automated host isolation", passed: true, detail: `${isolated} host(s) isolated` }],
    },
    {
      id: "applications", name: "Applications", score: Math.round(clamp(patchCompliancePercent(state) * 0.7 + compliantShare * 0.3)), max_score: 100,
      status: "Warning", detail: "Application allow-listing on servers; 3 browsers behind the latest major version.",
      checks: [{ name: "Patch assurance", passed: patchCompliancePercent(state) >= 85, detail: `${patchCompliancePercent(state)}% patched` }, { name: "Application allow-listing", passed: true }, { name: "SaaS OAuth consent review", passed: false }],
    },
    {
      id: "data", name: "Data", score: Math.round(clamp(84 + (encryptedShare - 85) * 0.2 - events.filter((e) => e.category === "Policy Violation" && e.status !== "Resolved").length * 6)), max_score: 100,
      status: "Warning", detail: "Sensitivity labels applied to 91% of confidential repositories; DLP policy in monitor mode.",
      checks: [{ name: "Data classification", passed: true }, { name: "DLP enforcement", passed: false, detail: "Monitor mode only" }, { name: "Encryption key rotation", passed: true }],
    },
    {
      id: "visibility", name: "Visibility & Analytics", score: Math.round(clamp(80 + coveredTactics * 1.4)), max_score: 100,
      status: "Pass", detail: `MITRE ATT&CK coverage ${Math.round((coveredTactics / MITRE_TACTICS.length) * 100)}% across ${MITRE_TACTICS.length} tactics.`,
      checks: [{ name: "Centralised logging", passed: true }, { name: "MITRE ATT&CK mapping", passed: true }, { name: "Threat hunting cadence", passed: coveredTactics >= 9 }],
    },
  ].map((p) => ({ ...p, score: Math.round(clamp(p.score)), status: p.score >= 85 ? "Pass" : p.score >= 70 ? "Warning" : "Fail" }));

  return {
    posture_score: posture,
    zero_trust_score: Math.round(avg(pillars.map((p) => p.score))),
    open_events: open.length,
    critical_events: openCritical,
    contained_today: containedOrResolved.length,
    avg_response_seconds: Math.round(avg(responseTimes)),
    detection_rate: round(clamp(93 + (containedOrResolved.length / Math.max(1, events.length)) * 6), 1),
    pillars,
    events,
    indicators: [...state.indicators].sort((a, b) => severityRank(b.severity) - severityRank(a.severity)),
    mitre_coverage: MITRE_TACTICS.map((t) => ({
      tactic: t.tactic,
      coverage: Math.round(clamp(t.coverage + (seeded(t.tactic.length * 7) - 0.5) * 6)),
      detections: Math.max(1, events.filter((e) => e.category && t.categories.includes(e.category)).length),
    })),
  };
}

export function buildSecurityAssessment(state: PlatformState, now: number): SecurityAssessment {
  const vulns = [...state.vulnerabilities].sort((a, b) => b.cvss - a.cvss);
  const openVulns = vulns.filter((v) => v.status === "Open");
  const openCrit = openVulns.filter((v) => v.severity === "Critical").length;
  const openHigh = openVulns.filter((v) => v.severity === "High").length;
  const openMed = openVulns.filter((v) => v.severity === "Medium").length;
  const openEvents = state.securityEvents.filter((e) => e.status !== "Resolved" && e.status !== "False Positive").length;
  const score = Math.round(clamp(100 - openCrit * 9 - openHigh * 4 - openMed * 1.5 - openEvents * 2));
  const grade = score >= 93 ? "A" : score >= 85 ? "B" : score >= 75 ? "C" : score >= 65 ? "D" : "F";
  const cat = (name: string, base: number, findings: number, summary: string, max = 100) => ({
    name, score: Math.round(clamp(base)), max_score: max, findings, summary,
  });
  const categories = [
    cat("Endpoint Protection", 96 - openCrit * 8 - openHigh * 2, openCrit + openHigh, "EDR coverage is strong; unpatched critical vulnerabilities on Windows hosts remain the main gap."),
    cat("Identity & Access", 88 - (state.securityEvents.some((e) => e.category === "Phishing" && e.status !== "Resolved") ? 8 : 0), 2, "MFA adoption is high; phishing-resistant methods are not yet enforced for all admins."),
    cat("Network Security", 90 - (state.securityEvents.some((e) => e.category === "Data Exfiltration" && e.status !== "Resolved") ? 7 : 0), 2, "Segmentation is in place; outbound DNS monitoring needs tighter egress rules."),
    cat("Data Protection", 86 - state.securityEvents.filter((e) => e.category === "Policy Violation").length * 6, 2, "DLP is deployed in monitor mode and should move to enforce for confidential labels."),
    cat("Vulnerability Management", 94 - openCrit * 12 - openHigh * 5 - openMed * 2, openVulns.length, "Scanning cadence is consistent; remediation SLA is being missed for critical CVEs."),
    cat("Incident Response", 82 + (state.autonomyMode === "full" ? 8 : 0), 1, "ARISE automated containment is active; tabletop exercise for ransomware is overdue."),
    cat("Security Awareness", 78 - state.securityEvents.filter((e) => e.category === "Phishing").length * 5, 2, "Phishing simulations show a 9% click rate; targeted training is recommended."),
  ];

  return {
    score,
    grade,
    assessed_at: new Date(now).toISOString(),
    categories,
    vulnerabilities: vulns,
    pen_test_summary: {
      last_test: new Date(now - 38 * DAY_MS).toISOString(),
      critical: Math.max(0, openCrit - 1),
      high: openHigh + 1,
      medium: openMed + 2,
      low: 4,
      scope: "External perimeter, corporate VPN, production web tier and sampled internal network segments",
      summary: "No unauthenticated path to domain admin was found. The assessors chained an outdated VPN client with a weak service-account password to reach the finance subnet. All critical findings were remediated during the engagement.",
    },
    recommendations: [
      { id: "rec-1", title: "Patch internet-facing hosts for CVE-2026-21412 within 48 hours", description: "A public exploit exists and 6 assets remain affected. Deploy through the emergency Canary → Broad patch ring.", impact: "High", effort: "Low", priority: 1, category: "Vulnerability Management" },
      { id: "rec-2", title: "Enforce phishing-resistant MFA for all administrators", description: "Move from push-based MFA to FIDO2 security keys for the 12 privileged accounts.", impact: "High", effort: "Medium", priority: 2, category: "Identity & Access" },
      { id: "rec-3", title: "Switch DLP policies from monitor to enforce for Confidential data", description: "The latest external-share event would have been blocked automatically.", impact: "High", effort: "Medium", priority: 3, category: "Data Protection" },
      { id: "rec-4", title: "Restrict outbound DNS to approved resolvers and enable DNS logging", description: "Detect and block DNS tunnelling from database and application subnets.", impact: "Medium", effort: "Medium", priority: 4, category: "Network Security" },
      { id: "rec-5", title: "Run a ransomware tabletop exercise with the incident response team", description: "Validate communication plans and backup restore steps against the current playbooks.", impact: "Medium", effort: "Low", priority: 5, category: "Incident Response" },
      { id: "rec-6", title: "Launch role-based phishing training for finance and sales", description: "Reduce click rate below 3% with quarterly simulations and micro-training.", impact: "Medium", effort: "Low", priority: 6, category: "Security Awareness" },
    ],
  };
}

// ---------------------------------------------------------------------------
// Compliance, risk & governance
// ---------------------------------------------------------------------------

export function buildComplianceOverview(state: PlatformState, now: number): ComplianceOverview {
  const frameworks: ComplianceFramework[] = COMPLIANCE_FRAMEWORKS.map((meta) => {
    const controls = state.controls.filter((c) => c.framework === meta.id);
    const compliant = controls.filter((c) => c.status === "Compliant").length;
    const partial = controls.filter((c) => c.status === "Partial").length;
    const non = controls.filter((c) => c.status === "Non-compliant").length;
    const total = controls.length;
    const score = total ? Math.round(((compliant + partial * 0.5) / total) * 100) : 0;
    const checked = controls.map((c) => c.last_checked_at ?? c.updated_at).sort().reverse()[0] ?? null;
    return { ...meta, score, compliant, partial, non_compliant: non, total_controls: total, last_assessed: checked };
  });
  const remediatedThisMonth = state.controls.filter((c) => c.status === "Compliant" && (c.evidence ?? "").startsWith("Remediated")).length + 6;
  return {
    overall_score: Math.round(avg(frameworks.map((f) => f.score))),
    frameworks,
    controls: [...state.controls].sort((a, b) => a.framework.localeCompare(b.framework) || a.control_ref.localeCompare(b.control_ref)),
    remediated_this_month: remediatedThisMonth,
    last_audit: new Date(now - 42 * DAY_MS).toISOString(),
  };
}

export function buildRiskOverview(state: PlatformState) {
  const risks = [...state.risks].sort((a, b) => b.score - a.score);
  const heat_map: Array<{ likelihood: number; impact: number; count: number; risk_ids: string[] }> = [];
  for (let likelihood = 5; likelihood >= 1; likelihood -= 1) {
    for (let impact = 1; impact <= 5; impact += 1) {
      const matching = risks.filter((r) => r.likelihood === likelihood && r.impact === impact);
      heat_map.push({ likelihood, impact, count: matching.length, risk_ids: matching.map((r) => r.id) });
    }
  }
  return {
    risks,
    policies: [...state.policies],
    total_risks: risks.length,
    high_risks: risks.filter((r) => (r.level === "High" || r.level === "Critical") && r.status !== "Closed" && r.status !== "Accepted").length,
    avg_score: round(avg(risks.map((r) => r.score)), 1),
    mitigated: risks.filter((r) => r.status === "Mitigating" || r.status === "Closed").length,
    heat_map,
  };
}

// ---------------------------------------------------------------------------
// Patch management
// ---------------------------------------------------------------------------

export function patchCompliancePercent(state: PlatformState): number {
  const affected = sum(state.patches.map((p) => p.affected_devices));
  const patched = sum(state.patches.map((p) => p.patched_devices));
  return affected ? Math.round((patched / affected) * 100) : 0;
}

export function buildPatchingOverview(state: PlatformState, _ctx: PlatformContext, now: number): PatchingOverview {
  const patches = [...state.patches].sort((a, b) => b.cvss - a.cvss || new Date(b.release_date).getTime() - new Date(a.release_date).getTime());
  const affected = sum(patches.map((p) => p.affected_devices));
  const patched = sum(patches.map((p) => p.patched_devices));
  const osGroups: Array<{ os: string; match: (d: Device) => boolean; apps: number }> = [
    { os: "Windows", match: (d) => d.os.startsWith("Windows"), apps: 48 },
    { os: "macOS", match: (d) => d.os === "macOS" || d.os === "iOS", apps: 36 },
    { os: "Linux", match: (d) => d.os === "Linux", apps: 41 },
    { os: "ChromeOS", match: (d) => d.os === "ChromeOS", apps: 18 },
  ];
  const os_coverage = osGroups
    .map((g) => {
      const list = state.devices.filter(g.match);
      return {
        os: g.os,
        devices: list.length,
        compliance_percent: list.length ? Math.round(avg(list.map((d) => d.patch_compliance_percent))) : 0,
        third_party_apps: g.apps,
      };
    })
    .filter((g) => g.devices > 0);
  const compliance = affected ? Math.round((patched / affected) * 100) : 0;
  const trend = Array.from({ length: 6 }, (_, i) => {
    const ts = now - (5 - i) * 7 * DAY_MS;
    const value = i === 5 ? compliance : Math.round(clamp(compliance - (5 - i) * 2.4 + (seeded(i * 3) - 0.5) * 3));
    return { bucket: new Date(ts).toISOString().slice(0, 10), compliant_percent: value };
  });
  return {
    patches,
    deployments: [...state.deployments].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
    stats: {
      total_patches: patches.length,
      pending: patches.filter((p) => p.status === "Pending").length,
      deployed: patches.filter((p) => p.status === "Deployed").length,
      failed: patches.filter((p) => p.status === "Failed" || p.status === "Rolled back").length,
      compliance_percent: compliance,
      devices_patched: patched,
      devices_total: affected,
      avg_cycle_hours: 6.4,
      apps_supported: 62,
    },
    os_coverage,
    trend,
  };
}

// ---------------------------------------------------------------------------
// AIRE
// ---------------------------------------------------------------------------

export function buildAireOverview(state: PlatformState, now: number): AireOverview {
  const events = [...state.aireEvents].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const autoResolved = events.filter((e) => (e.status === "auto_resolved" || e.status === "approved") && now - new Date(e.created_at).getTime() <= DAY_MS);
  const selfHealsToday = autoResolved.filter((e) => e.kind === "self_heal" || e.kind === "playbook").length;
  const autonomous = state.aireResolutions.length;
  const confidence = round(avg(events.map((e) => e.confidence)), 1);
  const confidence_series = Array.from({ length: 7 }, (_, i) => {
    const ts = now - (6 - i) * DAY_MS;
    const resolutions = 6 + Math.round(i * 1.3) + (i % 3);
    return {
      bucket: dayKey(ts),
      confidence: round(clamp(83 + i * 1.55 + (seeded(i * 11) - 0.5) * 2), 1),
      resolutions,
      autonomous: Math.round(resolutions * (0.55 + i * 0.045)),
    };
  });
  return {
    self_heals_today: selfHealsToday,
    autonomous_resolutions: autoResolved.length,
    pending_approvals: events.filter((e) => e.status === "pending_approval").length,
    avg_confidence: confidence,
    hours_saved: round(autoResolved.length * 0.85 + state.executions.length * 0.4, 1),
    automation_rate: events.length ? Math.round((events.filter((e) => e.status === "auto_resolved" || e.status === "approved").length / events.length) * 100) : 0,
    autonomy_mode: state.autonomyMode,
    events,
    confidence_series,
    recent_resolutions: [...state.aireResolutions].sort((a, b) => new Date(b.resolved_at).getTime() - new Date(a.resolved_at).getTime()).slice(0, 6),
  };
}

const LEARNED_PATTERNS = [
  { pattern: "Disk growth on PostgreSQL hosts correlates with WAL archive failures", occurrences: 34, confidence: 92, daysAgo: 1 },
  { pattern: "VPN disconnects spike after client version 7.2 rollout on Windows 11", occurrences: 27, confidence: 88, daysAgo: 2 },
  { pattern: "High CPU on srv-app-01 follows batch-worker memory leaks", occurrences: 23, confidence: 91, daysAgo: 3 },
  { pattern: "Payroll tickets surge on the first business day after month-end", occurrences: 19, confidence: 84, daysAgo: 5 },
  { pattern: "Print spooler stalls correlate with large PDF jobs from finance", occurrences: 16, confidence: 81, daysAgo: 8 },
  { pattern: "Phishing clicks peak within 20 minutes of company-wide emails", occurrences: 14, confidence: 79, daysAgo: 11 },
];

export function buildLearningOverview(state: PlatformState, now: number): AireLearningOverview {
  const helpful = state.feedback.filter((f) => f.rating === "helpful").length;
  const notHelpful = state.feedback.filter((f) => f.rating === "not_helpful").length;
  const total = state.feedback.length;
  const baseAccuracy = 94.6 + (helpful - notHelpful) * 0.2;
  return {
    model: {
      name: "PulseReason",
      version: "8.2.1",
      accuracy: round(clamp(baseAccuracy), 1),
      precision: 93.1,
      recall: 91.8,
      f1: 92.4,
      last_trained_at: new Date(now - 6 * HOUR_MS).toISOString(),
      training_samples: 18420 + state.feedback.length * 12,
    },
    accuracy_series: Array.from({ length: 8 }, (_, i) => ({
      bucket: dayKey(now - (7 - i) * 7 * DAY_MS),
      accuracy: round(clamp(86.2 + i * 1.15 + (seeded(i * 5) - 0.5) * 0.8), 1),
      precision: round(clamp(84.8 + i * 1.2 + (seeded(i * 7) - 0.5) * 0.9), 1),
      recall: round(clamp(83.4 + i * 1.25 + (seeded(i * 9) - 0.5) * 0.9), 1),
    })),
    feedback: { helpful, not_helpful: notHelpful, total, helpful_rate: total ? Math.round((helpful / total) * 1000) / 10 : 0 },
    knowledge: {
      articles: 48,
      playbooks: state.playbooks.length,
      resolved_incidents: 126 + state.executions.filter((e) => e.status === "completed").length,
      learned_patterns: 342 + state.feedback.length,
      growth_30d: 12.4,
    },
    top_learned_patterns: LEARNED_PATTERNS.map((p) => ({
      pattern: p.pattern,
      occurrences: p.occurrences,
      confidence: p.confidence,
      last_seen: new Date(now - p.daysAgo * DAY_MS).toISOString(),
    })),
    recent_feedback: [...state.feedback]
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, 10)
      .map((f) => ({ id: f.id, source: f.source, rating: f.rating, comment: f.comment, created_at: f.created_at })),
  };
}

export function resolutionFromEvent(event: AireEvent, now: number): { id: string; title: string; confidence: number; playbook: string; duration_seconds: number; resolved_at: string } {
  const start = new Date(event.created_at).getTime();
  return {
    id: `res-${event.id}`,
    title: event.title,
    confidence: event.confidence,
    playbook: event.source,
    duration_seconds: Math.max(5, Math.round((now - start) / 1000) % 240 || 18),
    resolved_at: new Date(now).toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Maturity assessment
// ---------------------------------------------------------------------------

const DIMENSION_BENCHMARKS: Record<string, { peer: number; leader: number; recs: string[] }> = {
  strategy: { peer: 62, leader: 92, recs: ["Publish a rolling 3-year IT strategy with measurable business outcomes", "Introduce service-based cost transparency and quarterly value reviews"] },
  service: { peer: 68, leader: 94, recs: ["Automate SLA measurement for every priority with escalation playbooks", "Run monthly major-incident reviews with tracked corrective actions"] },
  infrastructure: { peer: 64, leader: 93, recs: ["Close the monitoring blind spots on OT and network devices", "Keep a live dependency graph and use it for impact analysis"] },
  security: { peer: 58, leader: 95, recs: ["Adopt continuous control monitoring across two priority frameworks", "Run quarterly tabletop exercises and track remediation to closure"] },
  automation: { peer: 52, leader: 91, recs: ["Expand AIRE playbooks to the top 10 recurring ticket categories", "Add human-in-the-loop approval gates with full audit trails"] },
  experience: { peer: 56, leader: 90, recs: ["Introduce a formal digital employee experience score with monthly trend", "Expand the self-service portal with Copilot-assisted search"] },
};

export function maturityLevel(score: number): string {
  if (score >= 90) return "Leading";
  if (score >= 75) return "Advanced";
  if (score >= 60) return "Established";
  if (score >= 40) return "Developing";
  return "Beginning";
}

export function evaluateMaturity(answers: Record<string, number>, now: number): MaturityResult {
  const dimensions: MaturityDimension[] = MATURITY_DIMENSIONS.map((dim) => {
    const questions = MATURITY_QUESTIONS.filter((q) => q.dimension === dim.id);
    const values = questions.map((q) => clamp(Number(answers[q.id] ?? 2), 1, 4));
    const score = Math.round((avg(values) / 4) * 100);
    const bench = DIMENSION_BENCHMARKS[dim.id] ?? { peer: 60, leader: 90, recs: [] };
    return {
      id: dim.id,
      name: dim.name,
      description: dim.description,
      score,
      max_score: 100,
      level: maturityLevel(score),
      peer_average: bench.peer,
      leader_score: bench.leader,
      gap: score - bench.peer,
      recommendations: bench.recs,
    };
  });
  const overall = Math.round(avg(dimensions.map((d) => d.score)));
  const weakest = [...dimensions].sort((a, b) => a.score - b.score);
  const phases = [
    { phase: "Phase 1", title: `Quick wins — close the ${weakest[0]?.name ?? "priority"} gap`, months: "0–3 months", dim: weakest[0] },
    { phase: "Phase 2", title: `Build capability — ${weakest[1]?.name ?? "process"}`, months: "3–6 months", dim: weakest[1] },
    { phase: "Phase 3", title: `Scale and optimise — ${weakest[2]?.name ?? "automation"}`, months: "6–12 months", dim: weakest[2] },
  ];
  return {
    overall_score: overall,
    maturity_level: maturityLevel(overall),
    assessed_at: new Date(now).toISOString(),
    dimensions,
    peer_comparison: dimensions.map((d) => ({ dimension: d.name, you: d.score, peer_average: d.peer_average, leader: d.leader_score })),
    roadmap: phases.map((p) => ({
      phase: p.phase,
      title: p.title,
      months: p.months,
      items: [...(p.dim?.recommendations ?? []), `Target: reach ${Math.min(100, (p.dim?.peer_average ?? 60) + 8)}+ / 100 in ${p.dim?.name ?? "this dimension"}`],
    })),
    answers,
  };
}

export function buildMaturityOverview(state: PlatformState, now: number): MaturityOverview {
  const sorted = [...state.maturityAssessments].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const latest = sorted.length ? evaluateMaturity(sorted[0].answers, now) : null;
  return {
    latest,
    history: sorted.map((row) => {
      const result = evaluateMaturity(row.answers, now);
      return { id: row.id, overall_score: result.overall_score, maturity_level: result.maturity_level, created_at: row.created_at };
    }),
    questions: MATURITY_QUESTIONS,
    dimensions: MATURITY_DIMENSIONS.map((d) => ({ id: d.id, name: d.name, description: d.description })),
  };
}

// ---------------------------------------------------------------------------
// MSP dashboard
// ---------------------------------------------------------------------------

export function buildMspOverview(state: PlatformState, now: number): MspOverview {
  const tenants = [...state.tenants].sort((a, b) => b.mrr - a.mrr);
  const invoices = [...state.invoices].sort((a, b) => new Date(b.issued_at).getTime() - new Date(a.issued_at).getTime());
  const active = tenants.filter((t) => t.status === "Active");
  const revenue = sum(active.map((t) => t.mrr));
  const revenue_series = Array.from({ length: 6 }, (_, i) => {
    const ts = now - (5 - i) * 30 * DAY_MS;
    const factor = 1 - (5 - i) * 0.028;
    const rev = Math.round(revenue * factor);
    return { bucket: monthKey(ts), revenue: rev, costs: Math.round(rev * (0.41 + (5 - i) * 0.004)) };
  });
  const plans = ["Starter", "Professional", "Enterprise"];
  return {
    tenants,
    invoices,
    stats: {
      active_tenants: active.length,
      trial_tenants: tenants.filter((t) => t.status === "Trial").length,
      total_endpoints: sum(tenants.map((t) => t.endpoints)),
      total_users: sum(tenants.map((t) => t.users)),
      open_tickets: sum(tenants.map((t) => t.open_tickets)),
      avg_health_score: Math.round(avg(tenants.map((t) => t.health_score))),
      patch_compliance: Math.round(avg(tenants.map((t) => t.patch_compliance))),
      monthly_revenue: revenue,
      revenue_growth_percent: 8.4,
      overdue_invoices: invoices.filter((i) => i.status === "Overdue" || (i.status === "Due" && new Date(i.due_at).getTime() < now)).length,
    },
    revenue_series,
    plan_distribution: plans.map((plan) => ({ plan, count: tenants.filter((t) => t.plan === plan).length })),
  };
}

// ---------------------------------------------------------------------------
// Integrations, cost optimisation, benchmarking, cloud sync
// ---------------------------------------------------------------------------

export function buildMarketplaceOverview(state: PlatformState): MarketplaceOverview {
  const catalog = INTEGRATION_CATALOG;
  const names = new Map(catalog.map((c) => [c.id, c.name]));
  const connections = state.connections
    .filter((c) => names.has(c.integration_id))
    .map((c) => ({ ...c }));
  const categoryNames = Array.from(new Set(catalog.map((c) => c.category)));
  return {
    catalog,
    connections,
    categories: categoryNames.map((name) => ({ name, count: catalog.filter((c) => c.category === name).length })),
    stats: {
      total: catalog.length,
      connected: connections.filter((c) => c.status === "connected").length,
      available: catalog.length - connections.filter((c) => c.status === "connected").length,
      categories: categoryNames.length,
      avg_setup_minutes: Math.round(avg(catalog.map((c) => c.setup_minutes))),
    },
  };
}

const SPEND_BASE: Record<string, number> = {
  Licensing: 31600,
  Compute: 12400,
  Storage: 5400,
  SaaS: 6100,
  Cloud: 4300,
  Network: 2600,
};

export function buildCostOverview(state: PlatformState, now: number): CostOverview {
  const findings = [...state.costFindings].sort((a, b) => b.projected_annual_savings - a.projected_annual_savings);
  const counted = findings.filter((f) => f.status !== "dismissed");
  const identified = sum(counted.map((f) => f.projected_monthly_savings));
  const spend = sum(Object.values(SPEND_BASE)) + sum(findings.map((f) => f.current_monthly_cost));
  const categories = Object.keys(SPEND_BASE);
  const spend_breakdown = categories.map((category) => ({
    category,
    spend: SPEND_BASE[category] + sum(findings.filter((f) => f.category === category).map((f) => f.current_monthly_cost)),
    potential_savings: sum(counted.filter((f) => f.category === category).map((f) => f.projected_monthly_savings)),
  }));
  return {
    findings,
    stats: {
      total_monthly_spend: spend,
      total_identified_savings: identified,
      total_annual_savings: identified * 12,
      applied_savings: sum(findings.filter((f) => f.status === "applied").map((f) => f.projected_monthly_savings)),
      open_findings: findings.filter((f) => f.status === "open").length,
      applied_findings: findings.filter((f) => f.status === "applied").length,
      avg_savings_percent: spend ? round((identified / spend) * 100, 1) : 0,
    },
    spend_breakdown,
    trend: Array.from({ length: 6 }, (_, i) => {
      const ts = now - (5 - i) * 30 * DAY_MS;
      return {
        bucket: monthKey(ts),
        spend: Math.round(spend * (1 + (5 - i) * 0.011)),
        savings: Math.round(identified * (1 - (5 - i) * 0.27)),
      };
    }),
  };
}

const BENCHMARK_PEERS: Array<Omit<BenchmarkEntry, "id" | "is_you" | "industry" | "overall_score">> = [
  { name: "Northwind Logistics", health_score: 84, security_score: 86, compliance_score: 81, patch_compliance: 83, mttr_hours: 4.6, automation_rate: 62, user_sentiment: 82 },
  { name: "Acme Health", health_score: 87, security_score: 89, compliance_score: 90, patch_compliance: 88, mttr_hours: 4.1, automation_rate: 68, user_sentiment: 85 },
  { name: "Globex Financial", health_score: 90, security_score: 93, compliance_score: 94, patch_compliance: 92, mttr_hours: 3.2, automation_rate: 74, user_sentiment: 88 },
  { name: "Initech Software", health_score: 78, security_score: 75, compliance_score: 70, patch_compliance: 72, mttr_hours: 5.8, automation_rate: 55, user_sentiment: 76 },
  { name: "Meridian Retail", health_score: 82, security_score: 80, compliance_score: 76, patch_compliance: 79, mttr_hours: 5.1, automation_rate: 58, user_sentiment: 79 },
  { name: "Summit Manufacturing", health_score: 85, security_score: 83, compliance_score: 84, patch_compliance: 86, mttr_hours: 4.4, automation_rate: 65, user_sentiment: 81 },
];

type BenchmarkMetricKey =
  | "overall_score"
  | "health_score"
  | "security_score"
  | "compliance_score"
  | "patch_compliance"
  | "mttr_hours"
  | "automation_rate"
  | "user_sentiment";

const BENCHMARK_METRICS: Array<{ key: BenchmarkMetricKey; label: string; unit: string; higher: boolean; actions: string[]; impact: string }> = [
  { key: "overall_score", label: "Overall IT maturity", unit: " pts", higher: true, actions: ["Adopt a quarterly IT maturity review using this benchmark", "Prioritise the two lowest-scoring dimensions in the improvement plan"], impact: "Compound improvement across every metric" },
  { key: "health_score", label: "Device health", unit: "%", higher: true, actions: ["Remediate at-risk endpoints and enforce compliance baselines", "Auto-remediate configuration drift with AIRE playbooks"], impact: "Fewer incidents and reduced reactive workload" },
  { key: "security_score", label: "Security posture", unit: " pts", higher: true, actions: ["Close critical security events within the 1-hour SLA", "Enforce phishing-resistant MFA and network containment"], impact: "Lower breach likelihood and faster containment" },
  { key: "compliance_score", label: "Compliance readiness", unit: "%", higher: true, actions: ["Remediate non-compliant controls with named owners", "Automate evidence collection for priority frameworks"], impact: "Audit readiness with less manual effort" },
  { key: "patch_compliance", label: "Patch compliance", unit: "%", higher: true, actions: ["Move to CVSS-prioritised Canary → Pilot → Broad patch rings", "Set a 48-hour SLA for critical CVEs"], impact: "Shrinks the exploitable attack surface" },
  { key: "mttr_hours", label: "Mean time to resolve", unit: " hrs", higher: false, actions: ["Expand AIRE playbooks for the top recurring incidents", "Add automated diagnostics to the ticket intake flow"], impact: "Faster resolution and higher SLA attainment" },
  { key: "automation_rate", label: "Automation rate", unit: "%", higher: true, actions: ["Turn on supervised automation for low-risk remediations", "Convert resolved incidents into reusable playbooks"], impact: "More hours saved per engineer each week" },
  { key: "user_sentiment", label: "Employee experience", unit: "%", higher: true, actions: ["Act on ticket feedback themes in monthly service reviews", "Expand self-service and Copilot-assisted resolutions"], impact: "Higher satisfaction and reduced ticket volume" },
];

export function buildBenchmarkOverview(state: PlatformState, ctx: PlatformContext, now: number): BenchmarkOverview {
  const security = buildSecurityOverview(state, ctx, now);
  const compliance = buildComplianceOverview(state, now);
  const patching = buildPatchingOverview(state, ctx, now);
  const aire = buildAireOverview(state, now);
  const responseTimes = state.securityEvents.map((e) => e.response_time_seconds).filter((v): v is number => typeof v === "number");
  const youMetrics = {
    health_score: buildDeviceStats(state.devices).avg_health,
    security_score: security.posture_score,
    compliance_score: compliance.overall_score,
    patch_compliance: patching.stats.compliance_percent,
    mttr_hours: round(2.6 + avg(responseTimes) / 2400, 1),
    automation_rate: aire.automation_rate,
    user_sentiment: Math.round(clamp(84 + avg(state.feedback.map((f) => (f.rating === "helpful" ? 2 : -3))))),
  };
  const overall = (m: typeof youMetrics | Omit<BenchmarkEntry, "id" | "is_you" | "industry" | "overall_score" | "name">) =>
    Math.round(clamp(avg([m.health_score, m.security_score, m.compliance_score, m.patch_compliance, m.automation_rate, m.user_sentiment, clamp(100 - (m.mttr_hours - 2) * 12)])));

  const peers: BenchmarkEntry[] = BENCHMARK_PEERS.map((p, i) => ({ ...p, id: `peer-${i + 1}`, name: p.name, is_you: false, industry: "Professional Services", overall_score: overall(p) }));
  const you: BenchmarkEntry = { id: "you", name: ctx.organizationName || "Your organization", is_you: true, industry: "Professional Services", ...youMetrics, overall_score: overall(youMetrics) };

  const avgOf = (key: BenchmarkMetricKey) => round(avg(peers.map((p) => Number(p[key]))), 1);
  const leaders = {
    health_score: Math.max(...peers.map((p) => p.health_score)),
    security_score: Math.max(...peers.map((p) => p.security_score)),
    compliance_score: Math.max(...peers.map((p) => p.compliance_score)),
    patch_compliance: Math.max(...peers.map((p) => p.patch_compliance)),
    mttr_hours: Math.min(...peers.map((p) => p.mttr_hours)),
    automation_rate: Math.max(...peers.map((p) => p.automation_rate)),
    user_sentiment: Math.max(...peers.map((p) => p.user_sentiment)),
    overall_score: Math.max(...peers.map((p) => p.overall_score)),
  };
  const industry_averages = {
    health_score: avgOf("health_score"),
    security_score: avgOf("security_score"),
    compliance_score: avgOf("compliance_score"),
    patch_compliance: avgOf("patch_compliance"),
    mttr_hours: avgOf("mttr_hours"),
    automation_rate: avgOf("automation_rate"),
    user_sentiment: avgOf("user_sentiment"),
    overall_score: avgOf("overall_score"),
  };

  const entries = [...peers, you].sort((a, b) => b.overall_score - a.overall_score);
  const percentiles = BENCHMARK_METRICS.map((meta) => {
    const value = Number(you[meta.key]);
    const beaten = peers.filter((p) => (meta.higher ? value > Number(p[meta.key]) : value < Number(p[meta.key]))).length;
    return {
      metric: String(meta.key),
      label: meta.label,
      value,
      industry_avg: industry_averages[meta.key] as number,
      leader: leaders[meta.key] as number,
      percentile: Math.round((beaten / peers.length) * 100),
      unit: meta.unit,
      higher_is_better: meta.higher,
    };
  });

  const improvement_plan = BENCHMARK_METRICS.filter((m) => {
    const v = Number(you[m.key]);
    const lead = leaders[m.key] as number;
    return m.higher ? v < lead : v > lead;
  })
    .map((m) => {
      const v = Number(you[m.key]);
      const ind = industry_averages[m.key] as number;
      const lead = leaders[m.key] as number;
      const behindAverage = m.higher ? v < ind : v > ind;
      const gapAmount = m.higher ? Math.max(0, lead - v) : Math.max(0, v - lead);
      return {
        area: m.label,
        gap: behindAverage
          ? `${round(gapAmount, 1)}${m.unit} behind the leader; below the industry average (${ind}${m.unit}).`
          : `${round(gapAmount, 1)}${m.unit} behind the leader; ahead of the industry average (${ind}${m.unit}).`,
        priority: behindAverage ? ("High" as const) : gapAmount > 8 ? ("Medium" as const) : ("Low" as const),
        actions: m.actions,
        expected_impact: m.impact,
      };
    })
    .sort((a, b) => severityRank(b.priority) - severityRank(a.priority));

  void riskLevelFromScore;
  return {
    cohort: "Mid-market · 250–1,000 employees · Professional Services",
    generated_at: new Date(now).toISOString(),
    entries,
    industry_averages,
    leaders,
    you,
    percentiles,
    improvement_plan,
  };
}

export function buildCloudSyncOverview(state: PlatformState, now: number): CloudSyncOverview {
  const connections = [...state.cloudConnections];
  const runs = [...state.cloudRuns].sort((a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime());
  const connected = connections.filter((c) => c.status === "connected");
  const completed = runs.filter((r) => r.status === "completed").length;
  const lastSync = connections.map((c) => c.last_sync_at).filter((v): v is string => Boolean(v)).sort().reverse()[0] ?? null;
  return {
    connections,
    runs,
    stats: {
      total_users: sum(connected.map((c) => c.users_synced)),
      total_devices: sum(connected.map((c) => c.devices_synced)),
      connected_clouds: connected.length,
      last_sync_at: lastSync,
      sync_success_rate: runs.length ? round((completed / runs.length) * 100, 1) : 100,
      changes_today: sum(runs.filter((r) => now - new Date(r.started_at).getTime() <= DAY_MS).map((r) => r.changes_detected)),
    },
    pipeline: [
      { stage: "Delta sync", description: "Incremental user, device and licence changes pulled from Microsoft Graph and Google Admin SDK.", status: connected.length > 0 ? "active" : "idle" },
      { stage: "Event webhooks", description: "Change notifications stream directory and device events in near real time.", status: connected.some((c) => c.webhook_status === "active") ? "active" : "pending" },
      { stage: "AIRE predictive", description: "Sync history feeds AIRE models to predict licence, device and onboarding risks.", status: connected.some((c) => c.features.aire_predictive) ? "active" : "pending" },
      { stage: "Unified inventory", description: "Devices from Intune and ChromeOS are merged into Device Management with health scores.", status: connected.length > 0 ? "active" : "idle" },
    ],
  };
}

export function tenantInvoiceNumber(state: PlatformState): string {
  return `INV-2026-${String(1040 + state.invoices.length + 1).padStart(4, "0")}`;
}

export function nextMonthPeriod(now: number): string {
  return monthKey(now);
}

export type { Tenant };
