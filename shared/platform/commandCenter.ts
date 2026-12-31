// Command Center: unified AI-native overview with the Mythos 8-layer defense
// model, MRI score, priorities and simulated attack / stress scenarios.
import type {
  CommandCenterOverview,
  DefenseLayer,
  RiskLevel,
  SimulationResult,
} from "../types/platform";
import { ATTACK_SIMULATIONS, DEFENSE_LAYERS, STRESS_SIMULATIONS } from "../constants/platform";
import type { PlatformContext, PlatformState } from "./model";
import {
  DAY_MS,
  avg,
  clamp,
  dayKey,
  round,
  seeded,
  severityRank,
  sum,
} from "./utils";
import {
  buildAireOverview,
  buildComplianceOverview,
  buildDeviceStats,
  buildPatchingOverview,
  buildSecurityOverview,
} from "./overviews";

function riskLabel(severity: string): RiskLevel {
  const rank = severityRank(severity);
  return rank >= 4 ? "Critical" : rank === 3 ? "High" : rank === 2 ? "Medium" : "Low";
}

export function mriLabel(score: number): string {
  if (score >= 90) return "Optimised";
  if (score >= 80) return "Managed";
  if (score >= 70) return "Defined";
  if (score >= 55) return "Developing";
  return "Initial";
}

export function buildDefenseLayers(state: PlatformState, ctx: PlatformContext, now: number): DefenseLayer[] {
  const security = buildSecurityOverview(state, ctx, now);
  const compliance = buildComplianceOverview(state, now);
  const patching = buildPatchingOverview(state, ctx, now);
  const aire = buildAireOverview(state, now);
  const deviceStats = buildDeviceStats(state.devices);
  const compliantShare = deviceStats.total ? (deviceStats.compliant / deviceStats.total) * 100 : 0;
  const openEvents = state.securityEvents.filter((e) => e.status !== "Resolved" && e.status !== "False Positive");
  const countCategory = (...cats: string[]) => openEvents.filter((e) => cats.includes(e.category)).length;
  const resolvedShare = state.securityEvents.length
    ? (state.securityEvents.filter((e) => e.status === "Resolved" || e.status === "Contained").length / state.securityEvents.length) * 100
    : 0;

  const scores: Record<string, number> = {
    identity: security.posture_score * 0.55 + (100 - Math.min(45, countCategory("Phishing", "Brute Force", "Privilege Escalation") * 14)) * 0.45,
    endpoint: deviceStats.avg_health * 0.65 + compliantShare * 0.35,
    network: 88 - countCategory("Data Exfiltration", "Lateral Movement") * 9 - (state.devices.some((d) => d.status === "Isolated") ? 6 : 0),
    application: patching.stats.compliance_percent * 0.6 + avg(state.devices.map((d) => d.patch_compliance_percent)) * 0.4,
    data: 78 + compliance.overall_score * 0.14 - countCategory("Policy Violation", "Data Exfiltration") * 5,
    intel: 86 + Math.min(10, state.indicators.length * 1.1),
    response: 72 + aire.automation_rate * 0.16 + resolvedShare * 0.12,
    reporting: compliance.overall_score * 0.86 + 10,
  };

  return DEFENSE_LAYERS.map((meta) => {
    const score = Math.round(clamp(scores[meta.id] ?? 80));
    const signals = 34 + meta.layer * 9 + Math.round((seeded(meta.layer * 17) * 20));
    return {
      id: meta.id,
      layer: meta.layer,
      name: meta.name,
      description: meta.description,
      score,
      status: score >= 85 ? "operational" : score >= 70 ? "degraded" : "at_risk",
      signals,
      blocked: Math.round(signals * clamp(score / 100, 0.4, 0.99)),
    };
  });
}

export function buildCommandCenterOverview(state: PlatformState, ctx: PlatformContext, now: number): CommandCenterOverview {
  const nowIso = new Date(now).toISOString();
  const deviceStats = buildDeviceStats(state.devices);
  const security = buildSecurityOverview(state, ctx, now);
  const compliance = buildComplianceOverview(state, now);
  const patching = buildPatchingOverview(state, ctx, now);
  const aire = buildAireOverview(state, now);

  const activeAlerts = ctx.alerts.filter((a) => a.status !== "Resolved");
  const criticalAlerts = activeAlerts.filter((a) => a.severity === "Critical");
  const hasCriticalSecurity = state.securityEvents.some((e) => (e.status === "New" || e.status === "Investigating") && e.severity === "Critical");
  const infrastructureScore = Math.round(
    clamp(
      deviceStats.avg_health * 0.45 +
        patching.stats.compliance_percent * 0.25 +
        (100 - Math.min(48, activeAlerts.length * 4 + deviceStats.at_risk * 5 + (hasCriticalSecurity ? 10 : 0))) * 0.3,
    ),
  );
  const mri = Math.round(
    infrastructureScore * 0.25 + deviceStats.avg_health * 0.2 + security.posture_score * 0.3 + compliance.overall_score * 0.25,
  );
  const defense_layers = buildDefenseLayers(state, ctx, now);
  const openTickets = ctx.tickets.filter((t) => t.status !== "Resolved" && t.status !== "Closed");
  const priorityRank: Record<string, number> = { Critical: 4, High: 3, Medium: 2, Low: 1 };
  const isOverdue = (due: string | null | undefined) => Boolean(due && new Date(due).getTime() < now);

  const alerts = [...activeAlerts]
    .sort((a, b) => severityRank(b.severity) - severityRank(a.severity) || new Date(b.at).getTime() - new Date(a.at).getTime())
    .slice(0, 6)
    .map((a) => ({ id: a.id, title: a.message, severity: riskLabel(a.severity), status: a.status, source: a.source ?? "Monitoring", at: a.at }));

  const ticket_queue = [...openTickets]
    .sort((a, b) => (priorityRank[b.priority] ?? 0) - (priorityRank[a.priority] ?? 0) || (new Date(a.due_at ?? "2999-01-01").getTime() - new Date(b.due_at ?? "2999-01-01").getTime()))
    .slice(0, 6)
    .map((t) => ({ id: t.id, number: t.number, title: t.title, priority: t.priority, status: t.status, due_at: t.due_at ?? null, overdue: isOverdue(t.due_at) }));

  const health_series = Array.from({ length: 7 }, (_, i) => {
    const ts = now - (6 - i) * DAY_MS;
    const factor = (5 - i) * 1;
    return {
      bucket: dayKey(ts),
      health: Math.round(clamp(deviceStats.avg_health - factor * 0.9 + (seeded(i * 3) - 0.5) * 2.2)),
      security: Math.round(clamp(security.posture_score - factor * 1.3 + (seeded(i * 5) - 0.5) * 3)),
      compliance: Math.round(clamp(compliance.overall_score - factor * 0.8 + (seeded(i * 7) - 0.5) * 1.8)),
    };
  });

  type Priority = CommandCenterOverview["priorities"][number];
  const priorities: Priority[] = [];
  for (const ev of state.securityEvents) {
    if ((ev.status === "New" || ev.status === "Investigating") && (ev.severity === "Critical" || ev.severity === "High")) {
      priorities.push({
        id: `sec-${ev.id}`,
        title: ev.status === "New" ? `Respond to: ${ev.title}` : `Continue investigating: ${ev.title}`,
        severity: ev.severity,
        module: "Security Ops",
        reason: `${ev.category} · MITRE ${ev.mitre_technique ?? "unmapped"} · ${ev.confidence}% confidence`,
        action_label: "Open Security Ops",
        link: "/security",
      });
    }
  }
  if (aire.pending_approvals > 0) {
    priorities.push({
      id: "aire-approvals",
      title: `${aire.pending_approvals} AIRE action${aire.pending_approvals === 1 ? "" : "s"} awaiting approval`,
      severity: "High",
      module: "AIRE",
      reason: "Supervised automations are paused at the human approval gate.",
      action_label: "Review approvals",
      link: "/aire",
    });
  }
  const topPrediction = state.predictions.filter((p) => p.status === "active").sort((a, b) => b.risk_score - a.risk_score)[0];
  if (topPrediction && topPrediction.risk_score >= 75) {
    priorities.push({
      id: `pred-${topPrediction.id}`,
      title: topPrediction.title,
      severity: topPrediction.risk_score >= 88 ? "Critical" : "High",
      module: "Predictive Alerts",
      reason: `${topPrediction.confidence}% confidence · ${topPrediction.trend} · ${topPrediction.horizon_hours}h horizon`,
      action_label: "View prediction",
      link: "/aire/predictions",
    });
  }
  const worstDevice = [...state.devices].sort((a, b) => b.risk_score - a.risk_score)[0];
  if (worstDevice && worstDevice.status === "At risk") {
    priorities.push({
      id: `dev-${worstDevice.id}`,
      title: `Remediate at-risk device ${worstDevice.name}`,
      severity: "High",
      module: "Device Management",
      reason: `Health ${worstDevice.health_score} · Risk ${worstDevice.risk_score} · Patch compliance ${worstDevice.patch_compliance_percent}%`,
      action_label: "Open devices",
      link: "/devices",
    });
  }
  const nonCompliant = compliance.controls.filter((c) => c.status === "Non-compliant").length;
  if (nonCompliant > 0) {
    priorities.push({
      id: "compliance-gaps",
      title: `${nonCompliant} compliance control${nonCompliant === 1 ? "" : "s"} non-compliant`,
      severity: "Medium",
      module: "Compliance & Governance",
      reason: `Overall readiness ${compliance.overall_score}% across ${compliance.frameworks.length} frameworks.`,
      action_label: "Remediate controls",
      link: "/compliance",
    });
  }
  const pendingPatches = patching.patches.filter((p) => p.status === "Pending");
  const criticalPatches = pendingPatches.filter((p) => p.severity === "Critical" || p.severity === "High").length;
  if (criticalPatches > 0) {
    priorities.push({
      id: "patch-gaps",
      title: `${criticalPatches} high-risk patch${criticalPatches === 1 ? "" : "es"} awaiting approval`,
      severity: "Medium",
      module: "Patch Management",
      reason: `Patch compliance is ${patching.stats.compliance_percent}%; CVSS-ranked queue is ready.`,
      action_label: "Approve patches",
      link: "/patching",
    });
  }
  priorities.sort((a, b) => severityRank(b.severity) - severityRank(a.severity));

  return {
    generated_at: nowIso,
    organization_name: ctx.organizationName || "PulseDesk Workspace",
    infrastructure_score: infrastructureScore,
    device_health_score: deviceStats.avg_health,
    security_score: security.posture_score,
    compliance_score: compliance.overall_score,
    automation_rate: aire.automation_rate,
    mri_score: mri,
    mri_label: mriLabel(mri),
    defense_layers,
    stats: {
      devices: deviceStats.total,
      devices_online: deviceStats.online,
      devices_at_risk: deviceStats.at_risk,
      active_alerts: activeAlerts.length,
      critical_alerts: criticalAlerts.length,
      open_tickets: openTickets.length,
      sla_breached: openTickets.filter((t) => isOverdue(t.due_at)).length,
      open_incidents: ctx.incidents.filter((i) => i.status !== "Resolved" && i.status !== "Closed").length,
      self_heals_today: aire.self_heals_today,
      pending_approvals: aire.pending_approvals,
      active_predictions: state.predictions.filter((p) => p.status === "active").length,
      patch_compliance: patching.stats.compliance_percent,
      connected_integrations: state.connections.filter((c) => c.status === "connected").length,
    },
    alerts,
    ticket_queue,
    health_series,
    priorities: priorities.slice(0, 6),
    simulations: {
      attack: ATTACK_SIMULATIONS.map((s) => ({ ...s })),
      stress: STRESS_SIMULATIONS.map((s) => ({ ...s })),
    },
  };
}

export function attackSimulationResult(id: string, simulationId: string, now: number): SimulationResult {
  const scenario = ATTACK_SIMULATIONS.find((s) => s.id === simulationId) ?? ATTACK_SIMULATIONS[0];
  const titles: Record<string, { summary: string; timeline: SimulationResult["timeline"]; metrics: Record<string, string> }> = {
    ransomware: {
      summary: "All 8 Mythos defense layers engaged. The payload was contained on the canary endpoint before lateral movement; no production impact.",
      timeline: [
        { at_offset_seconds: 0, label: "Simulated payload execution", status: "completed", detail: "Synthetic encryption behaviour started on canary host LAB-SIM-01." },
        { at_offset_seconds: 3, label: "Endpoint behaviour blocked", status: "blocked", detail: "Layer 2 blocked the shadow-copy deletion API call." },
        { at_offset_seconds: 6, label: "Host isolated automatically", status: "detected", detail: "Layer 3 removed the host from the network, keeping management access." },
        { at_offset_seconds: 14, label: "Credentials rotated & forensics captured", status: "mitigated", detail: "Layer 7 revoked sessions and captured volatile evidence." },
      ],
      metrics: { "Mean time to detect": "3s", "Mean time to contain": "9s", "Layers engaged": "8 of 8", "Production impact": "None" },
    },
    phishing: {
      summary: "The simulated credential phishing email was delivered to a canary mailbox. The link was detonated in the sandbox, the landing domain blocked and the canary account's sessions revoked.",
      timeline: [
        { at_offset_seconds: 0, label: "Canary mailbox receives lure", status: "completed", detail: "Email delivered with synthetic credential-harvesting link." },
        { at_offset_seconds: 2, label: "Link detonated in sandbox", status: "detected", detail: "Layer 6 identified a credential-harvesting page with a newly registered domain." },
        { at_offset_seconds: 5, label: "Domain blocked at DNS and web gateway", status: "blocked", detail: "Layer 3 pushed the block to 100% of endpoints and resolvers." },
        { at_offset_seconds: 12, label: "Canary sessions revoked", status: "mitigated", detail: "Layer 1 revoked tokens and flagged the account for training." },
      ],
      metrics: { "Lures delivered": "1", "Lures blocked": "1", "Time to block domain": "5s", "Production impact": "None" },
    },
    lateral: {
      summary: "Pass-the-hash attempts from the canary endpoint were denied by credential guard, the host was isolated and the targeted service accounts were rotated.",
      timeline: [
        { at_offset_seconds: 0, label: "Simulated pass-the-hash authentication", status: "completed", detail: "Injected NTLM authentication from canary host LAB-SIM-02." },
        { at_offset_seconds: 4, label: "Credential Guard denied authentication", status: "blocked", detail: "Layer 1 blocked reuse of the synthetic service-account hash." },
        { at_offset_seconds: 7, label: "Host isolated and account rotated", status: "mitigated", detail: "Layer 3 isolated the source host; Layer 7 rotated the targeted account." },
      ],
      metrics: { "Attempts blocked": "12 of 12", "Time to isolate": "7s", "Accounts rotated": "1", "Production impact": "None" },
    },
    exfil: {
      summary: "The simulated DNS tunnelling transfer was identified within 90 seconds, the destination sinkholed and outbound DNS restricted for the source subnet.",
      timeline: [
        { at_offset_seconds: 0, label: "Simulated tunnelling begins", status: "completed", detail: "Canary service emits synthetic TXT queries to a simulated C2." },
        { at_offset_seconds: 45, label: "Anomaly detected", status: "detected", detail: "Layer 3 DNS analytics flagged query volume above baseline." },
        { at_offset_seconds: 90, label: "Destination sinkholed", status: "blocked", detail: "Threat intel feed block applied at the recursive resolver." },
        { at_offset_seconds: 120, label: "Egress restricted and incident opened", status: "mitigated", detail: "Layer 7 opened a tabletop incident for analyst follow-up." },
      ],
      metrics: { "Data exfiltrated": "0 bytes", "Time to detect": "45s", "Time to block": "90s", "Production impact": "None" },
    },
  };
  const selected = titles[scenario.id] ?? titles.ransomware;
  return {
    id,
    simulation_id: scenario.id,
    name: scenario.name,
    kind: "attack",
    status: "completed",
    summary: selected.summary,
    timeline: selected.timeline,
    metrics: selected.metrics,
    created_event_id: null,
    created_prediction_id: null,
    created_at: new Date(now).toISOString(),
  };
}

export function stressSimulationResult(id: string, simulationId: string, now: number): SimulationResult {
  const scenario = STRESS_SIMULATIONS.find((s) => s.id === simulationId) ?? STRESS_SIMULATIONS[0];
  const data: Record<string, { summary: string; timeline: SimulationResult["timeline"]; metrics: Record<string, string>; predictionTitle: string }> = {
    "cpu-surge": {
      summary: "The stress profile drove the production fleet to 95% CPU for 15 simulated minutes. Monitoring raised 3 alerts, AIRE predicted impact and proposed the High CPU remediation playbook.",
      timeline: [
        { at_offset_seconds: 0, label: "Load injection started", status: "completed", detail: "Synthetic batch job pinned 6 of 8 vCPUs on canary hosts." },
        { at_offset_seconds: 180, label: "CPU threshold alert", status: "detected", detail: "srv-app-01 crossed 90% for 3 minutes; alert opened." },
        { at_offset_seconds: 420, label: "AIRE prediction raised", status: "mitigated", detail: "Forecast 92% saturation across the fleet with 84% confidence." },
        { at_offset_seconds: 900, label: "Playbook proposed and load ended", status: "mitigated", detail: "High CPU remediation queued for approval; metrics recovered." },
      ],
      metrics: { "Peak CPU": "95%", Alerts: "3", "Prediction confidence": "84%", "Hours saved": "2.5" },
      predictionTitle: "CPU saturation following simulated load surge",
    },
    "memory-leak": {
      summary: "Memory climbed steadily to 93% on canary web hosts. The leak detector flagged the top process and estimated 4 hours until paging.",
      timeline: [
        { at_offset_seconds: 0, label: "Leak simulation started", status: "completed", detail: "Synthetic worker allocates 120 MB/min on canary hosts." },
        { at_offset_seconds: 600, label: "Memory growth trend confirmed", status: "detected", detail: "Sustained upward trend on 2 of 3 web hosts." },
        { at_offset_seconds: 1800, label: "Exhaustion predicted", status: "mitigated", detail: "Forecast threshold breach in 4 hours with 81% confidence." },
      ],
      metrics: { "Peak memory": "93%", "Growth rate": "+7.2%/hr", "Lead time": "4h", "Prediction confidence": "81%" },
      predictionTitle: "Memory exhaustion on web tier following leak simulation",
    },
    "disk-fill": {
      summary: "Stress profile filled the data volume to 94% within six simulated hours. AIRE raised a prediction at hour four and proposed the disk recovery playbook.",
      timeline: [
        { at_offset_seconds: 0, label: "Log growth injected", status: "completed", detail: "Simulated 18 GB/day growth on /var." },
        { at_offset_seconds: 14400, label: "Prediction raised", status: "detected", detail: "AIRE forecast threshold breach in 2.5 hours with 87% confidence." },
        { at_offset_seconds: 18000, label: "Playbook proposed", status: "mitigated", detail: "Disk space recovery playbook queued for approval." },
      ],
      metrics: { "Peak disk usage": "94%", "Prediction lead time": "6h", "Playbook confidence": "87%", Alerts: "2" },
      predictionTitle: "Disk exhaustion on srv-db-01 following fill simulation",
    },
    "network-latency": {
      summary: "400ms of latency was injected between application and database tiers. SLO burn alerts fired and the VPN connectivity triage playbook identified the degraded path.",
      timeline: [
        { at_offset_seconds: 0, label: "Latency injection started", status: "completed", detail: "400ms added to database tier ingress." },
        { at_offset_seconds: 120, label: "API response-time alert", status: "detected", detail: "p95 latency rose from 180ms to 610ms." },
        { at_offset_seconds: 240, label: "Degraded path identified", status: "mitigated", detail: "Traceroute implicated the staging transit gateway." },
      ],
      metrics: { "Added latency": "400ms", "Peak p95": "610ms", "SLO burn": "2.4x", Alerts: "2" },
      predictionTitle: "Latency SLO breach risk on the application tier",
    },
  };
  const selected = data[scenario.id] ?? data["cpu-surge"];
  return {
    id,
    simulation_id: scenario.id,
    name: scenario.name,
    kind: "stress",
    status: "completed",
    summary: selected.summary,
    timeline: selected.timeline,
    metrics: { ...selected.metrics, "Simulated prediction": selected.predictionTitle },
    created_event_id: null,
    created_prediction_id: null,
    created_at: new Date(now).toISOString(),
  };
}

export function stressPredictionTitle(simulationId: string): string {
  switch (simulationId) {
    case "memory-leak":
      return "Memory exhaustion on web tier following leak simulation";
    case "disk-fill":
      return "Disk exhaustion following fill simulation";
    case "network-latency":
      return "Latency SLO breach risk on the application tier";
    default:
      return "CPU saturation following simulated load surge";
  }
}

export { sum };
