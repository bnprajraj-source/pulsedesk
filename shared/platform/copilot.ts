// PulseDesk Copilot — deterministic, data-grounded answer engine. It reads the
// live platform state (and optional LLM is never required) so responses work
// in demo and production alike. Scripts are generated for review only.
import type {
  CopilotAction,
  CopilotFact,
  CopilotReply,
  CopilotStatus,
} from "../types/platform";
import { COPILOT_CAPABILITIES, COPILOT_EXAMPLE_PROMPTS } from "../constants/platform";
import type { PlatformContext } from "./model";
import type { PlatformStore } from "./store";
import {
  buildAireOverview,
  buildComplianceOverview,
  buildCostOverview,
  buildDeviceStats,
  buildMspOverview,
  buildPatchingOverview,
  buildSecurityOverview,
} from "./overviews";
import { buildCommandCenterOverview } from "./commandCenter";
import { avg, round, severityRank } from "./utils";

export function getCopilotStatus(): CopilotStatus {
  return {
    available: true,
    mode: "rules",
    provider: "PulseDesk PulseReason",
    model: null,
    message: "Copilot is answering from your live PulseDesk data using the built-in reasoning engine. No external LLM is required.",
    capabilities: [...COPILOT_CAPABILITIES],
    example_prompts: [...COPILOT_EXAMPLE_PROMPTS],
  };
}

function ticketCategory(lower: string): string {
  if (/vpn|wi-?fi|network|dns|latency|connect|firewall|internet/.test(lower)) return "Network";
  if (/email|outlook|mailbox|smtp|calendar/.test(lower)) return "Email";
  if (/printer|print|scan/.test(lower)) return "Printing";
  if (/password|login|sign.?in|account|locked|access|permission|mfa/.test(lower)) return "Access & Permissions";
  if (/phish|malware|virus|ransom|security|suspicious/.test(lower)) return "Security";
  if (/laptop|monitor|keyboard|battery|hardware|dock/.test(lower)) return "Hardware";
  if (/app|software|portal|error|crash|install|license|licence/.test(lower)) return "Software";
  return "General";
}

function ticketPriority(lower: string): "Low" | "Medium" | "High" | "Critical" {
  if (/critical|outage|down for everyone|everyone|total(ly)? down|ransom|breach|production down/.test(lower)) return "Critical";
  if (/urgent|asap|blocked|can'?t work|cannot work|slow|slowness|failing|error|disconnect/.test(lower)) return "High";
  if (/minor|question|how do i|whenever|cosmetic/.test(lower)) return "Low";
  return "Medium";
}

function extractTicketTitle(text: string): string {
  const stripped = text
    .replace(/^\s*(please\s+|hey\s+|hi\s+|can you\s+|could you\s+|i want to\s+|i need to\s+)?/i, "")
    .replace(/^(create|open|raise|log|file|submit)\s+(me\s+|us\s+)?(a\s+|an\s+|new\s+)?(support\s+|service\s+|helpdesk\s+)?ticket\s*(for|about|regarding|that|:|-)?\s*/i, "")
    .replace(/^["']|["']$/g, "")
    .replace(/[.!?]+$/g, "")
    .trim();
  const title = stripped.length >= 4 ? stripped : "General IT support request raised via Copilot";
  return title.charAt(0).toUpperCase() + title.slice(1);
}

const ACTIONS = {
  commandCenter: { label: "Open Command Center", type: "link", target: "/command-center" } as CopilotAction,
  security: { label: "Open Security Ops", type: "link", target: "/security" } as CopilotAction,
  compliance: { label: "Open Compliance", type: "link", target: "/compliance" } as CopilotAction,
  patching: { label: "Open Patch Management", type: "link", target: "/patching" } as CopilotAction,
  devices: { label: "Open Device Management", type: "link", target: "/devices" } as CopilotAction,
  predictions: { label: "Open Predictive Alerts", type: "link", target: "/aire/predictions" } as CopilotAction,
  aire: { label: "Open AIRE Dashboard", type: "link", target: "/aire" } as CopilotAction,
  playbooks: { label: "Open Playbooks", type: "link", target: "/aire/playbooks" } as CopilotAction,
  tickets: { label: "Open Tickets", type: "link", target: "/tickets" } as CopilotAction,
  cost: { label: "Open Cost Optimization", type: "link", target: "/cost" } as CopilotAction,
  msp: { label: "Open MSP Dashboard", type: "link", target: "/msp" } as CopilotAction,
  monitoring: { label: "Open Monitoring", type: "link", target: "/monitoring" } as CopilotAction,
  integrations: { label: "Open Integrations", type: "link", target: "/integrations" } as CopilotAction,
};

export async function generateCopilotReply(store: PlatformStore, message: string, ctx: PlatformContext): Promise<CopilotReply> {
  const now = store.now();
  const state = store.state;
  const text = message.trim();
  const lower = text.toLowerCase();
  const id = `copilot-${now}-${Math.round(Math.random() * 1e5)}`;
  const createdAt = new Date(now).toISOString();
  const base = { id, role: "assistant" as const, generated_by: "rules" as const, created_at: createdAt };
  const userFirst = ctx.user.name.split(" ")[0] || "there";

  // ---------------------------------------------------------- conversational ticketing
  if (/\b(create|raise|log|file|submit|open)\s+(me\s+|us\s+)?(a\s+|an\s+|new\s+)?(support\s+|service\s+|helpdesk\s+)?ticket\b/.test(lower)) {
    const title = extractTicketTitle(text);
    const category = ticketCategory(lower);
    const priority = ticketPriority(lower);
    const description = `Raised through PulseDesk Copilot by ${ctx.user.name}: "${text}"`;
    let createdTicket: CopilotReply["created_ticket"] = null;
    if (ctx.createTicket) {
      try {
        const ticket = await ctx.createTicket({ title, description, priority, category });
        createdTicket = { id: ticket.id, number: ticket.number, title: ticket.title };
      } catch {
        createdTicket = null;
      }
    }
    const facts: CopilotFact[] = [
      { label: "Title", value: title, source: "Extracted from your message" },
      { label: "Category", value: category, source: "Copilot classifier" },
      { label: "Priority", value: priority, source: "Keyword urgency analysis" },
      { label: "Requester", value: ctx.user.name, source: "Signed-in profile" },
    ];
    return {
      ...base,
      intent: "create_ticket",
      confidence: 0.93,
      content: createdTicket
        ? `Done, ${userFirst} — I've created ticket **#${createdTicket.number} — ${createdTicket.title}** with ${priority} priority in the ${category} category. It is now in the service desk queue and will be triaged by the ${category} team. You can add more detail or attachments from the ticket page.`
        : `I understood this as a new ticket: **${title}** (${priority} priority, ${category}). I couldn't reach the ticketing service from this session, so please retry or use the New Ticket form.`,
      facts,
      suggestions: ["Check the status of my ticket", "Show my open tickets", "What is the SLA for this priority?"],
      actions: createdTicket ? [{ label: `View ticket #${createdTicket.number}`, type: "link", target: `/tickets/${createdTicket.id}` }, ACTIONS.tickets] : [ACTIONS.tickets],
      created_ticket: createdTicket,
    };
  }

  // ---------------------------------------------------------- script generation
  if (/\b(script|powershell|bash|shell|kql|query|command)\b/.test(lower)) {
    let script = "";
    let title = "Diagnostic script";
    let notes = "Read-only diagnostic script generated for review. Copilot never executes generated scripts — copy it, review it, then run it through an approved runbook.";
    if (/disk|space|volume|storage/.test(lower)) {
      title = "Disk space check";
      script = /kql/.test(lower)
        ? `Perf\n| where ObjectName == "LogicalDisk" and CounterName == "% Free Space"\n| summarize FreeGB = min(CounterValue) by Computer, InstanceName\n| where FreeGB < 15\n| order by FreeGB asc`
        : /bash|shell|linux/.test(lower)
          ? `#!/usr/bin/env bash\n# Report filesystem usage and flag volumes above 85%\ndf -hP | awk 'NR==1 || $5+0 > 85'\necho "Largest directories under /var:"\ndu -sh /var/* 2>/dev/null | sort -rh | head -n 10`
          : `# Read-only disk space report for Windows hosts\nGet-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | ForEach-Object {\n  $used = [math]::Round((($_.Size - $_.FreeSpace) / $_.Size) * 100, 1)\n  [pscustomobject]@{\n    Drive = $_.DeviceID\n    SizeGB = [math]::Round($_.Size / 1GB, 1)\n    FreeGB = [math]::Round($_.FreeSpace / 1GB, 1)\n    UsedPercent = $used\n  }\n} | Sort-Object UsedPercent -Descending | Format-Table -AutoSize`;
    } else if (/cpu|process|load/.test(lower)) {
      title = "CPU diagnostics";
      script = /bash|shell|linux/.test(lower)
        ? `#!/usr/bin/env bash\n# Show load average and the top CPU-consuming processes\nuptime\nps -eo pid,comm,%cpu,%mem --sort=-%cpu | head -n 11`
        : `# Read-only CPU diagnostics for Windows hosts\nGet-Process | Sort-Object CPU -Descending | Select-Object -First 10 Name, Id, @{n='CPU(s)';e={[math]::Round($_.CPU,1)}}, @{n='MemMB';e={[math]::Round($_.WorkingSet64/1MB,1)}} | Format-Table -AutoSize`;
    } else if (/sign.?in|login|audit|log|event|kql/.test(lower)) {
      title = "Sign-in and audit log query";
      script = `SigninLogs\n| where TimeGenerated > ago(24h)\n| where ResultType != 0\n| summarize Failures = count(), Users = dcount(UserPrincipalName) by IPAddress, Location = tostring(Location), AppDisplayName\n| where Failures >= 5\n| order by Failures desc`;
      notes = "KQL query generated for review against Microsoft Sentinel / Entra ID sign-in logs. It is read-only and never auto-executed.";
    } else if (/service|restart|port|network|vpn/.test(lower)) {
      title = "Service and network check";
      script = /bash|shell|linux/.test(lower)
        ? `#!/usr/bin/env bash\n# Check listening ports and a target service status\nss -tulpn | grep LISTEN\nsystemctl --no-pager --type=service --state=running | head -n 20`
        : `# Read-only service health check for Windows hosts\nGet-Service | Where-Object { $_.Status -ne 'Running' -and $_.StartType -eq 'Automatic' } | Select-Object Name, DisplayName, Status | Format-Table -AutoSize\nTest-NetConnection -ComputerName "vpn.pulsedesk.example" -Port 443 | Select-Object ComputerName, RemotePort, TcpTestSucceeded`;
    } else {
      title = "System inventory script";
      script = /kql/.test(lower)
        ? `Heartbeat\n| where TimeGenerated > ago(1h)\n| summarize LastSeen = max(TimeGenerated) by Computer\n| order by LastSeen asc`
        : `# Read-only system inventory for Windows hosts\nGet-ComputerInfo | Select-Object CsName, WindowsProductName, OsHardwareAbstractionLayer, CsTotalPhysicalMemory | Format-List\nGet-HotFix | Sort-Object InstalledOn -Descending | Select-Object -First 5 HotFixID, InstalledOn | Format-Table -AutoSize`;
    }
    return {
      ...base,
      intent: "generate_script",
      confidence: 0.9,
      content: `Here is a **${title}** for review:\n\n\`\`\`${/kql/.test(lower) ? "kusto" : /bash|shell/.test(lower) ? "bash" : "powershell"}\n${script}\n\`\`\`\n\n${notes}`,
      facts: [
        { label: "Script type", value: title, source: "Copilot script generator" },
        { label: "Execution policy", value: "Review only — never auto-executed", source: "PulseDesk safety guardrails" },
        { label: "Suggested delivery", value: "Approved runbook operation", source: "Runbook allow-list" },
      ],
      suggestions: ["Generate a script to check CPU usage", "Show me the runbooks page", "What playbooks handle disk space?"],
      actions: [{ label: "Open Runbooks", type: "link", target: "/runbooks" }, ACTIONS.playbooks],
    };
  }

  // ---------------------------------------------------------- specific server diagnostics
  const mentionedServer = ctx.servers.find((s) => lower.includes(s.name.toLowerCase())) ?? (/(db-01|database)/.test(lower) ? ctx.servers.find((s) => /db/i.test(s.name)) : undefined) ?? (/(web-01|web server)/.test(lower) ? ctx.servers.find((s) => /web/i.test(s.name)) : undefined);
  if (mentionedServer && /(slow|why|issue|problem|health|status|alert|cpu|memory|disk|down)/.test(lower)) {
    const relatedAlerts = ctx.alerts.filter((a) => a.message.toLowerCase().includes(mentionedServer.name.toLowerCase()) || a.id.includes(mentionedServer.id));
    const relatedPredictions = state.predictions.filter((p) => p.target_name.toLowerCase() === mentionedServer.name.toLowerCase() && p.status !== "dismissed");
    const topPrediction = relatedPredictions.sort((a, b) => b.risk_score - a.risk_score)[0];
    const facts: CopilotFact[] = [
      { label: "Server", value: `${mentionedServer.name} (${mentionedServer.environment ?? "production"})`, source: "Monitoring inventory" },
      { label: "CPU", value: `${mentionedServer.cpu_percent ?? "n/a"}%`, source: "Latest agent metric" },
      { label: "Memory", value: `${mentionedServer.memory_percent ?? "n/a"}%`, source: "Latest agent metric" },
      { label: "Disk", value: `${mentionedServer.disk_percent ?? "n/a"}%`, source: "Latest agent metric" },
      { label: "Active alerts", value: String(relatedAlerts.length), source: "Alert engine" },
    ];
    if (topPrediction) {
      facts.push({ label: "AIRE prediction", value: `${topPrediction.title} (${topPrediction.confidence}% confidence)`, source: "AIRE Predictive" });
    }
    const reasons: string[] = [];
    if ((mentionedServer.disk_percent ?? 0) >= 85) reasons.push(`disk usage is at ${mentionedServer.disk_percent}% — the leading contributor`);
    if ((mentionedServer.memory_percent ?? 0) >= 80) reasons.push(`memory is under pressure at ${mentionedServer.memory_percent}%`);
    if ((mentionedServer.cpu_percent ?? 0) >= 75) reasons.push(`CPU is elevated at ${mentionedServer.cpu_percent}%`);
    if (relatedAlerts.length > 0) reasons.push(`${relatedAlerts.length} active alert${relatedAlerts.length === 1 ? "" : "s"} reference this host`);
    const answer = reasons.length > 0
      ? `**${mentionedServer.name}** is showing signs of strain. Based on the latest telemetry: ${reasons.join("; ")}.${topPrediction ? ` AIRE predicts: ${topPrediction.title.toLowerCase()} — I recommend: ${topPrediction.recommended_action}` : " I recommend the Disk space recovery playbook once you confirm the growth trend."}`
      : `**${mentionedServer.name}** looks healthy in the latest telemetry: CPU ${mentionedServer.cpu_percent ?? "n/a"}%, memory ${mentionedServer.memory_percent ?? "n/a"}%, disk ${mentionedServer.disk_percent ?? "n/a"}% with no active alerts tied to it.`;
    return {
      ...base,
      intent: "server_diagnostics",
      confidence: 0.88,
      content: answer,
      facts,
      suggestions: ["Which playbooks can remediate this?", "Show me active alerts", "Create a ticket for this issue"],
      actions: [ACTIONS.monitoring, ACTIONS.playbooks, ACTIONS.tickets],
    };
  }

  // ---------------------------------------------------------- environment health
  if (/(health|overview|how is|how's|status of my|environment|mri|command center|summary|everything)/.test(lower)) {
    const cc = buildCommandCenterOverview(state, ctx, now);
    return {
      ...base,
      intent: "environment_health",
      confidence: 0.92,
      content: `Here's the current health of **${ctx.organizationName}**:\n\n- **MRI score:** ${cc.mri_score}/100 (${cc.mri_label})\n- **Device health:** ${cc.device_health_score}% across ${cc.stats.devices} devices (${cc.stats.devices_at_risk} at risk)\n- **Security posture:** ${cc.security_score}/100 with ${cc.stats.pending_approvals} AIRE approval(s) pending and ${cc.stats.active_predictions} active prediction(s)\n- **Compliance readiness:** ${cc.compliance_score}% · **Patch compliance:** ${cc.stats.patch_compliance}%\n- **Service desk:** ${cc.stats.open_tickets} open tickets (${cc.stats.sla_breached} at SLA risk), ${cc.stats.active_alerts} active alerts, ${cc.stats.open_incidents} open incidents\n- **Automation:** ${cc.automation_rate}% of AIRE actions resolved autonomously, ${cc.stats.self_heals_today} self-heals today\n\n${cc.priorities[0] ? `**Top priority:** ${cc.priorities[0].title} — ${cc.priorities[0].reason}` : "No urgent priorities right now."}`,
      facts: [
        { label: "MRI score", value: `${cc.mri_score}/100 · ${cc.mri_label}`, source: "Command Center" },
        { label: "Device health", value: `${cc.device_health_score}%`, source: "Device Management" },
        { label: "Security posture", value: `${cc.security_score}/100`, source: "Security Ops" },
        { label: "Compliance", value: `${cc.compliance_score}%`, source: "Compliance & Governance" },
        { label: "Automation rate", value: `${cc.automation_rate}%`, source: "AIRE" },
      ],
      suggestions: ["Which devices are at risk of failing?", "Show me critical security events", "What is our compliance score?", "Why is db-01 slow?"],
      actions: [ACTIONS.commandCenter, ACTIONS.aire],
    };
  }

  // ---------------------------------------------------------- devices at risk
  if (/(device|endpoint|laptop|computer).*(risk|fail|predict|worse|problem)|at.risk|failing devices|device health/.test(lower)) {
    const stats = buildDeviceStats(state.devices);
    const risky = [...state.devices].filter((d) => d.status === "At risk" || d.risk_score >= 50).sort((a, b) => b.risk_score - a.risk_score).slice(0, 5);
    return {
      ...base,
      intent: "device_risk",
      confidence: 0.9,
      content: `${stats.at_risk} device${stats.at_risk === 1 ? " is" : "s are"} currently **at risk** (average fleet health ${stats.avg_health}%, ${stats.compliant}/${stats.total} compliant). The highest-risk endpoints are:\n\n${risky.map((d) => `- **${d.name}** (${d.owner_name ?? "unassigned"}) — risk ${d.risk_score}, health ${d.health_score}, patch compliance ${d.patch_compliance_percent}%${d.status === "Isolated" ? ", isolated" : ""}`).join("\n") || "- None above the risk threshold."}\n\nI recommend isolating or remediating ${risky[0]?.name ?? "the riskiest endpoint"} first and running a device sync to refresh compliance state.`,
      facts: [
        { label: "Devices at risk", value: String(stats.at_risk), source: "Device Management" },
        { label: "Average health", value: `${stats.avg_health}%`, source: "Device Management" },
        { label: "Non-compliant", value: String(stats.total - stats.compliant), source: "Compliance baseline" },
        { label: "Highest risk", value: risky[0] ? `${risky[0].name} (${risky[0].risk_score})` : "None", source: "Predictive risk model" },
      ],
      suggestions: ["Show me critical security events", "Which patches are pending?", "What is the health of my environment right now?"],
      actions: [ACTIONS.devices, ACTIONS.predictions],
    };
  }

  // ---------------------------------------------------------- security
  if (/(security|threat|breach|malware|ransom|phish|incident.*secur|attack|vulnerab)/.test(lower)) {
    const sec = buildSecurityOverview(state, ctx, now);
    const open = sec.events.filter((e) => e.status !== "Resolved" && e.status !== "False Positive");
    const critical = open.filter((e) => e.severity === "Critical" || e.severity === "High");
    return {
      ...base,
      intent: "security_overview",
      confidence: 0.91,
      content: `**Security posture: ${sec.posture_score}/100** · Zero-trust score ${sec.zero_trust_score}/100 · Detection rate ${sec.detection_rate}%\n\nThere are **${sec.open_events} open security event${sec.open_events === 1 ? "" : "s"}** (${sec.critical_events} critical). Highest severity right now:\n\n${(critical.length ? critical : open).slice(0, 4).map((e) => `- **${e.title}** — ${e.severity} · ${e.status}${e.mitre_technique ? ` · MITRE ${e.mitre_technique}` : ""} · ${e.confidence}% confidence`).join("\n") || "- No open events. Nice work."}\n\n${sec.critical_events > 0 ? "Contain critical events first — isolating a host and rotating credentials are available as one-click actions in Security Ops." : "Keep an eye on the highest-confidence events and review new indicators."}`,
      facts: [
        { label: "Posture score", value: `${sec.posture_score}/100`, source: "Security Ops" },
        { label: "Open events", value: `${sec.open_events} (${sec.critical_events} critical)`, source: "Security event stream" },
        { label: "Avg response time", value: `${sec.avg_response_seconds}s`, source: "ARISE automation" },
        { label: "Threat indicators", value: String(sec.indicators.length), source: "Threat intelligence" },
      ],
      suggestions: ["Isolate the compromised device", "What is our compliance score?", "Which devices are at risk of failing?"],
      actions: [ACTIONS.security, ACTIONS.playbooks],
    };
  }

  // ---------------------------------------------------------- compliance
  if (/(compliance|gdpr|hipaa|soc ?2|iso ?27001|nist|cis |pci|cmcc|cmmc|audit|governance|control)/.test(lower)) {
    const comp = buildComplianceOverview(state, now);
    const worst = [...comp.frameworks].sort((a, b) => a.score - b.score).slice(0, 3);
    const gaps = comp.controls.filter((c) => c.status === "Non-compliant");
    return {
      ...base,
      intent: "compliance_overview",
      confidence: 0.9,
      content: `**Overall compliance readiness is ${comp.overall_score}%** across ${comp.frameworks.length} frameworks. Lowest-scoring frameworks:\n\n${worst.map((f) => `- **${f.name}** — ${f.score}% (${f.compliant} compliant, ${f.partial} partial, ${f.non_compliant} non-compliant of ${f.total_controls})`).join("\n")}\n\n${gaps.length ? `There are **${gaps.length} non-compliant controls** needing action, including: ${gaps.slice(0, 3).map((g) => `${g.framework} ${g.control_ref} — ${g.title}`).join("; ")}.` : "No controls are currently non-compliant."} The last audit was ${new Date(comp.last_audit ?? now).toLocaleDateString()}.`,
      facts: [
        { label: "Overall score", value: `${comp.overall_score}%`, source: "Compliance & Governance" },
        { label: "Frameworks tracked", value: String(comp.frameworks.length), source: "Framework register" },
        { label: "Lowest framework", value: worst[0] ? `${worst[0].name} (${worst[0].score}%)` : "n/a", source: "Control assessment" },
        { label: "Non-compliant controls", value: String(gaps.length), source: "Control register" },
      ],
      suggestions: ["Show me critical security events", "What is our overall IT risk?", "Which patches are pending?"],
      actions: [ACTIONS.compliance],
    };
  }

  // ---------------------------------------------------------- patching
  if (/(patch|update|kb\d|cve-|vulnerab|rollout|ring)/.test(lower)) {
    const p = buildPatchingOverview(state, ctx, now);
    const pending = p.patches.filter((x) => x.status === "Pending");
    return {
      ...base,
      intent: "patching_overview",
      confidence: 0.9,
      content: `**Patch compliance is ${p.stats.compliance_percent}%** (${p.stats.devices_patched} of ${p.stats.devices_total} device-patch assignments). There are **${p.stats.pending} pending** patch${p.stats.pending === 1 ? "" : "es"}, ${p.stats.deployed} deployed and ${p.stats.failed} failed or rolled back.\n\nHighest-risk pending patches:\n\n${pending.slice(0, 5).map((x) => `- **${x.title}** — CVSS ${x.cvss} (${x.severity})${x.cve_id ? ` · ${x.cve_id}` : ""} · affects ${x.affected_devices} device(s)`).join("\n") || "- No pending patches."}\n\nApprove the critical ones and roll them out through Canary → Pilot → Broad rings, with automatic rollback on failure.`,
      facts: [
        { label: "Patch compliance", value: `${p.stats.compliance_percent}%`, source: "Patch Management" },
        { label: "Pending patches", value: String(p.stats.pending), source: "Patch catalogue" },
        { label: "Highest CVSS pending", value: pending[0] ? `${pending[0].cvss} (${pending[0].cve_id ?? pending[0].title})` : "None", source: "Vulnerability feed" },
        { label: "Applications supported", value: String(p.stats.apps_supported), source: "Patch catalogue" },
      ],
      suggestions: ["Show me critical security events", "What is our compliance score?", "Which devices are at risk of failing?"],
      actions: [ACTIONS.patching, ACTIONS.security],
    };
  }

  // ---------------------------------------------------------- predictions
  if (/(predict|forecast|will fail|about to fail|hours left|capacity)/.test(lower)) {
    const active = state.predictions.filter((p) => p.status !== "dismissed" && p.status !== "resolved").sort((a, b) => b.risk_score - a.risk_score);
    return {
      ...base,
      intent: "predictions",
      confidence: 0.88,
      content: `AIRE is tracking **${active.length} active prediction${active.length === 1 ? "" : "s"}**. Highest risk:\n\n${active.slice(0, 4).map((x) => `- **${x.title}** — risk ${x.risk_score}, ${x.confidence}% confidence · horizon ${x.horizon_hours}h · ${x.trend}`).join("\n") || "- No active predictions."}\n\n${active[0] ? `For ${active[0].target_name}: ${active[0].recommended_action}` : ""}`,
      facts: active.slice(0, 3).map((x) => ({ label: x.target_name, value: `${x.title} (risk ${x.risk_score})`, source: "AIRE Predictive" })),
      suggestions: ["What playbooks can remediate these?", "What is the health of my environment right now?"],
      actions: [ACTIONS.predictions, ACTIONS.playbooks],
    };
  }

  // ---------------------------------------------------------- AIRE / automation
  if (/(aire|automat|self.?heal|playbook|autonomous|runbook|workflow)/.test(lower)) {
    const aire = buildAireOverview(state, now);
    return {
      ...base,
      intent: "automation_overview",
      confidence: 0.87,
      content: `AIRE is running in **${aire.autonomy_mode}** mode. Today it has completed **${aire.autonomous_resolutions} autonomous resolution${aire.autonomous_resolutions === 1 ? "" : "s"}**, ${aire.self_heals_today} self-heal${aire.self_heals_today === 1 ? "" : "s"} and saved an estimated **${aire.hours_saved} engineer hours**.\n\n- Automation rate: **${aire.automation_rate}%**\n- Average confidence: **${aire.avg_confidence}%**\n- Pending human approvals: **${aire.pending_approvals}**\n- Active playbooks: **${state.playbooks.filter((p) => p.is_active).length}**\n\n${aire.pending_approvals > 0 ? "There are approvals waiting in the AIRE dashboard — reviewing them keeps the supervised loop moving." : "Nothing is waiting for approval."}`,
      facts: [
        { label: "Autonomy mode", value: aire.autonomy_mode, source: "AIRE settings" },
        { label: "Autonomous resolutions", value: String(aire.autonomous_resolutions), source: "AIRE" },
        { label: "Average confidence", value: `${aire.avg_confidence}%`, source: "AIRE confidence model" },
        { label: "Hours saved", value: `${aire.hours_saved}h`, source: "AIRE value tracking" },
      ],
      suggestions: ["Show me active predictions", "What is the health of my environment right now?", "Create a ticket to review automation"],
      actions: [ACTIONS.aire, ACTIONS.playbooks],
    };
  }

  // ---------------------------------------------------------- tickets & SLA
  if (/(ticket|sla|queue|service desk|assignee|breach)/.test(lower)) {
    const open = ctx.tickets.filter((t) => t.status !== "Resolved" && t.status !== "Closed");
    const overdue = open.filter((t) => t.due_at && new Date(t.due_at).getTime() < now);
    const critical = open.filter((t) => t.priority === "Critical" || t.priority === "High");
    return {
      ...base,
      intent: "ticket_overview",
      confidence: 0.86,
      content: `There are **${open.length} open ticket${open.length === 1 ? "" : "s"}** in the service desk, ${critical.length} of them High or Critical, and **${overdue.length} at risk of breaching SLA** (past due).\n\n${critical.slice(0, 4).map((t) => `- **#${t.number} ${t.title}** — ${t.priority} · ${t.status}${t.due_at && new Date(t.due_at).getTime() < now ? " · overdue" : ""}`).join("\n") || "- No high-priority tickets open."}\n\nWant me to raise a new ticket? Just say "Create a ticket for …".`,
      facts: [
        { label: "Open tickets", value: String(open.length), source: "Service desk" },
        { label: "High/Critical", value: String(critical.length), source: "Ticket priorities" },
        { label: "Past due", value: String(overdue.length), source: "SLA policies" },
      ],
      suggestions: ["Create a ticket for VPN slowness reported by finance", "What is the health of my environment right now?"],
      actions: [ACTIONS.tickets],
    };
  }

  // ---------------------------------------------------------- cost
  if (/(cost|spend|saving|licen[cs]e|budget|money|waste)/.test(lower)) {
    const cost = buildCostOverview(state, now);
    const top = cost.findings.filter((f) => f.status === "open").slice(0, 3);
    return {
      ...base,
      intent: "cost_overview",
      confidence: 0.86,
      content: `Monthly technology spend is **$${cost.stats.total_monthly_spend.toLocaleString()}**. PulseDesk has identified **$${cost.stats.total_identified_savings.toLocaleString()}/month** in savings — about $${cost.stats.total_annual_savings.toLocaleString()} per year (${cost.stats.avg_savings_percent}% of spend).\n\nTop opportunities:\n\n${top.map((f) => `- **${f.title}** — save $${f.projected_monthly_savings.toLocaleString()}/month (${f.effort} effort, ${f.risk} risk)`).join("\n") || "- No open opportunities."}`,
      facts: [
        { label: "Monthly spend", value: `$${cost.stats.total_monthly_spend.toLocaleString()}`, source: "Cost Optimization" },
        { label: "Annual savings identified", value: `$${cost.stats.total_annual_savings.toLocaleString()}`, source: "Cost findings" },
        { label: "Open findings", value: String(cost.stats.open_findings), source: "Cost Optimization" },
      ],
      suggestions: ["Show me MSP tenant health", "What is our compliance score?", "What is the health of my environment right now?"],
      actions: [ACTIONS.cost],
    };
  }

  // ---------------------------------------------------------- MSP / tenants
  if (/(msp|tenant|client|managed service|invoice|billing)/.test(lower)) {
    const msp = buildMspOverview(state, now);
    const risky = [...msp.tenants].sort((a, b) => a.health_score - b.health_score).slice(0, 3);
    return {
      ...base,
      intent: "msp_overview",
      confidence: 0.85,
      content: `You are managing **${msp.tenants.length} tenants** (${msp.stats.active_tenants} active, ${msp.stats.trial_tenants} on trial) with **${msp.stats.total_endpoints.toLocaleString()} endpoints** and **${msp.stats.total_users.toLocaleString()} users**.\n\n- Monthly recurring revenue: **$${msp.stats.monthly_revenue.toLocaleString()}**\n- Average tenant health: **${msp.stats.avg_health_score}%** · patch compliance ${msp.stats.patch_compliance}%\n- Open tickets across tenants: **${msp.stats.open_tickets}** · overdue invoices: ${msp.stats.overdue_invoices}\n\nLowest-health tenants:\n\n${risky.map((t) => `- **${t.name}** — health ${t.health_score}%, security ${t.security_score}%, ${t.open_alerts} open alerts, plan ${t.plan}`).join("\n")}`,
      facts: [
        { label: "Tenants", value: `${msp.tenants.length} (${msp.stats.active_tenants} active)`, source: "MSP Dashboard" },
        { label: "Monthly revenue", value: `$${msp.stats.monthly_revenue.toLocaleString()}`, source: "Billing" },
        { label: "Avg tenant health", value: `${msp.stats.avg_health_score}%`, source: "Tenant telemetry" },
        { label: "Overdue invoices", value: String(msp.stats.overdue_invoices), source: "Invoices" },
      ],
      suggestions: ["What is the health of my environment right now?", "Show me critical security events"],
      actions: [ACTIONS.msp],
    };
  }

  // ---------------------------------------------------------- integrations
  if (/(integration|connect|marketplace|webhook|sync)/.test(lower)) {
    const connected = state.connections.filter((c) => c.status === "connected");
    return {
      ...base,
      intent: "integrations_overview",
      confidence: 0.82,
      content: `**${connected.length} integrations are connected** out of ${state.connections.length} configured. They include ${connected.slice(0, 5).map((c) => c.integration_id).join(", ")}. The marketplace has dozens more tools across ITSM, RMM, Microsoft, cloud, security and identity categories — connect one in a few minutes from the Integrations page.`,
      facts: [
        { label: "Connected", value: String(connected.length), source: "Integrations Marketplace" },
        { label: "Needs attention", value: String(state.connections.filter((c) => c.status === "error").length), source: "Connection health" },
      ],
      suggestions: ["What is the health of my environment right now?", "Show me my cloud sync status"],
      actions: [ACTIONS.integrations],
    };
  }

  // ---------------------------------------------------------- greeting / help fallback
  const greeting = /^(hi|hello|hey|good (morning|afternoon|evening)|help|what can you do)\b/.test(lower);
  const missingData = ctx.servers.length === 0 && ctx.alerts.length === 0;
  return {
    ...base,
    intent: greeting || missingData ? "help" : "general",
    confidence: greeting ? 0.95 : 0.55,
    content: greeting
      ? `Hi ${userFirst}! I'm **PulseDesk Copilot**. I can explain the health of your environment, diagnose servers, summarise security events, compliance, patching and predictions, create tickets for you, and draft review-only diagnostic scripts.\n\nTry one of the suggestions below, or ask something like "Why is db-01 slow?" or "Create a ticket for VPN slowness reported by finance".`
      : `I'm not fully sure what you're asking, so here's what I can help with: environment health, server diagnostics, device risk, security events, compliance, patching, AIRE predictions and playbooks, tickets/SLA, cost savings and MSP tenants. You can also ask me to create a ticket or draft a diagnostic script.\n\nTry rephrasing with one of those topics — for example "What is our compliance score?"`,
    facts: [
      { label: "Data sources", value: "Live PulseDesk workspace state", source: "Copilot" },
      { label: "Mode", value: "PulseReason reasoning engine (no external LLM)", source: "Copilot status" },
    ],
    suggestions: COPILOT_EXAMPLE_PROMPTS.slice(3, 7),
    actions: [ACTIONS.commandCenter, ACTIONS.tickets, ACTIONS.security],
  };
}

export function averageConfidence(values: number[]): number {
  return round(avg(values), 1);
}

export { severityRank };
