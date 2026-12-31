// Transport-agnostic request routing for every AI-native platform endpoint.
// Returns `null` when the path is not owned by this module so the host (demo
// backend or Express) can continue to its own routes.
import type { PlatformContext, PlatformRequest } from "./model";
import { PlatformError } from "./model";
import type { PlatformStore, PlatformActor } from "./store";
import { DAY_MS, avg, clamp, round } from "./utils";

export interface PlatformHttpResult {
  status: number;
  body: unknown;
}

const STAFF = ["ADMIN", "ENGINEER", "VIEWER"];
const WRITERS = ["ADMIN", "ENGINEER"];

function actorOf(req: PlatformRequest): PlatformActor {
  return { id: req.user.id, name: req.user.name, email: req.user.email, role: req.user.role };
}

function requireStaff(req: PlatformRequest): void {
  if (!STAFF.includes(req.user.role)) throw new PlatformError(403, "Your role cannot access this endpoint");
}

function requireWrite(req: PlatformRequest): void {
  requireStaff(req);
  if (!WRITERS.includes(req.user.role)) throw new PlatformError(403, "Your role cannot modify this resource");
}

function requireAdmin(req: PlatformRequest): void {
  if (req.user.role !== "ADMIN") throw new PlatformError(403, "Only administrators can perform this action");
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : value === undefined || value === null ? fallback : String(value);
}

function tokens(input: string): string[] {
  return Array.from(new Set(input.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 3)));
}

// ---------------------------------------------------------------------------
// Ticket AI triage & incident AI investigation (read-only reasoning helpers)
// ---------------------------------------------------------------------------

export interface TicketTriage {
  ticket_id: string;
  generated_at: string;
  confidence: number;
  summary: string;
  suggested_category: string;
  category_reason: string;
  suggested_priority: "Low" | "Medium" | "High" | "Critical";
  priority_reason: string;
  suggested_assignee: { team: string; user_id: string | null; name: string | null; reason: string };
  similar_tickets: Array<{ id: string; number: number; title: string; status: string; similarity: number }>;
  suggested_response: string;
  next_steps: string[];
}

function triageTicket(ticketId: string, ctx: PlatformContext, now: number): TicketTriage {
  const ticket = ctx.tickets.find((t) => t.id === ticketId);
  if (!ticket) throw new PlatformError(404, "Ticket not found");
  const haystack = `${ticket.title} ${ticket.description ?? ""} ${ticket.category ?? ""}`.toLowerCase();
  const catRules: Array<[RegExp, string, string]> = [
    [/vpn|wi-?fi|network|dns|latency|disconnect|firewall/, "Network", "Network connectivity keywords detected"],
    [/email|outlook|mailbox|smtp|calendar|bounce/, "Email", "Mail flow keywords detected"],
    [/printer|print|spool|scan/, "Printing", "Printing keywords detected"],
    [/password|login|sign.?in|locked|mfa|access|permission|account/, "Access & Permissions", "Identity and access keywords detected"],
    [/phish|malware|virus|ransom|suspicious|breach/, "Security", "Security keywords detected"],
    [/laptop|monitor|keyboard|battery|dock|hardware/, "Hardware", "Hardware keywords detected"],
    [/payroll|portal|error 500|crash|application|software|install|licen[cs]e/, "Software", "Application keywords detected"],
  ];
  const catMatch = catRules.find(([re]) => re.test(haystack));
  const category = catMatch ? catMatch[1] : ticket.category && ticket.category !== "General" ? ticket.category : "General";
  const categoryReason = catMatch ? catMatch[2] : "No strong category signals — keeping the current classification";

  let priority: TicketTriage["suggested_priority"] = "Medium";
  let priorityReason = "Standard urgency; no SLA-critical keywords found";
  if (/outage|everyone|company.?wide|production down|data loss|ransom|breach|security incident/.test(haystack)) {
    priority = "Critical";
    priorityReason = "Widespread impact or security keywords indicate a critical incident";
  } else if (/urgent|blocked|can'?t work|cannot work|multiple users|payroll|error 500|failing|every few minutes/.test(haystack)) {
    priority = "High";
    priorityReason = "Business-impacting symptoms affecting the user's ability to work";
  } else if (/question|how (do|to)|minor|cosmetic|whenever i|suggestion/.test(haystack)) {
    priority = "Low";
    priorityReason = "Low-impact request or how-to question";
  }
  // Escalate when existing priority is higher than the suggestion.
  const rank: Record<string, number> = { Low: 1, Medium: 2, High: 3, Critical: 4 };
  if (rank[ticket.priority] > rank[priority]) {
    priority = ticket.priority as TicketTriage["suggested_priority"];
    priorityReason = "Existing priority is higher than the suggested level — keeping it";
  }

  const teams: Record<string, string> = {
    Network: "Network Engineering",
    Email: "Messaging & Collaboration",
    Printing: "Endpoint Support",
    "Access & Permissions": "Identity & Access Team",
    Security: "Security Operations",
    Hardware: "Endpoint Support",
    Software: "Application Support",
    General: "Service Desk (Tier 1)",
  };
  const words = tokens(haystack);
  const similar = ctx.tickets
    .filter((t) => t.id !== ticket.id)
    .map((t) => {
      const other = tokens(`${t.title} ${t.description ?? ""}`);
      const overlap = words.filter((w) => other.includes(w)).length;
      const union = new Set([...words, ...other]).size || 1;
      return { t, similarity: Math.round((overlap / union) * 100) };
    })
    .filter((x) => x.similarity > 0)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, 3)
    .map((x) => ({ id: x.t.id, number: x.t.number, title: x.t.title, status: x.t.status, similarity: x.similarity }));

  const topSim = similar[0]?.similarity ?? 0;
  const confidence = round(clamp(0.72 + Math.min(0.16, words.length * 0.015) + (catMatch ? 0.06 : 0) + (topSim > 15 ? 0.04 : 0), 0.55, 0.97), 2);

  const firstSteps: Record<string, string[]> = {
    Network: ["Confirm whether the issue affects one user or a site", "Collect VPN client version and recent disconnect timestamps", "Check gateway health and latency on the Monitoring page"],
    Email: ["Verify mail flow with a test message", "Check mailbox rules and quarantine for the user"],
    Printing: ["Confirm the printer is online and reachable", "Restart the print spooler if jobs are stuck"],
    "Access & Permissions": ["Verify the requester's identity", "Check account lockout state and MFA methods"],
    Security: ["Do not interact with suspicious links or attachments", "Escalate to Security Operations immediately"],
    Hardware: ["Capture device serial and warranty status", "Run a hardware diagnostic on the device"],
    Software: ["Reproduce the error and capture the exact message", "Check recent releases and related incidents"],
    General: ["Ask the requester for screenshots and exact error text", "Confirm impact and urgency"],
  };
  const steps = firstSteps[category] ?? firstSteps.General;
  const suggestedResponse = `Hi ${ticket.requester_name ?? "there"},\n\nThanks for reaching out about "${ticket.title}". ${category === "Network" ? "We're checking your VPN and network path now" : category === "Access & Permissions" ? "We're reviewing your account and access settings" : category === "Software" ? "We're reproducing the error on our side" : "We've picked this up and are investigating"}.\n\n${steps[0]}. We'll update you as soon as we have more information — your reference is #${ticket.number}.`;

  return {
    ticket_id: ticket.id,
    generated_at: new Date(now).toISOString(),
    confidence,
    summary: `Likely **${category}** issue at **${priority}** priority for the ${teams[category] ?? teams.General} team. ${similar.length ? `Closest historical ticket: #${similar[0].number} (${similar[0].similarity}% similar).` : "No closely similar historical tickets found."}`,
    suggested_category: category,
    category_reason: categoryReason,
    suggested_priority: priority,
    priority_reason: priorityReason,
    suggested_assignee: {
      team: teams[category] ?? teams.General,
      user_id: ticket.assignee_id ?? null,
      name: ticket.assignee_name ?? null,
      reason: ticket.assignee_name ? `Already assigned to ${ticket.assignee_name}; keep ownership if workload allows.` : `Route to ${teams[category] ?? teams.General} based on the classified category.`,
    },
    similar_tickets: similar,
    suggested_response: suggestedResponse,
    next_steps: steps,
  };
}

export interface IncidentInvestigation {
  incident_id: string;
  generated_at: string;
  engine: string;
  confidence: number;
  summary: string;
  likely_cause: string;
  impact: string;
  evidence: Array<{ source: string; fact: string }>;
  timeline: Array<{ at: string; event: string }>;
  recommended_steps: Array<{ title: string; detail: string; priority: "Immediate" | "High" | "Medium" }>;
  related_playbooks: Array<{ id: string; name: string; reason: string }>;
  related_predictions: Array<{ id: string; title: string; risk_score: number; confidence: number }>;
}

function investigateIncidentMvp(id: string, ctx: PlatformContext, store: PlatformStore, now: number): IncidentInvestigation {
  const incident = ctx.incidents.find((i) => i.id === id);
  if (!incident) throw new PlatformError(404, "Incident not found");
  const state = store.state;
  const server = ctx.servers.find((s) => s.id === incident.server_id) ?? ctx.servers.find((s) => incident.title.toLowerCase().includes(s.name.toLowerCase()));
  const relatedAlerts = server ? ctx.alerts.filter((a) => a.server_id === server.id || a.message.toLowerCase().includes(server.name.toLowerCase())) : ctx.alerts.filter((a) => tokens(a.message).some((w) => tokens(incident.title).includes(w))).slice(0, 3);
  const relatedPredictions = state.predictions.filter((p) => p.status === "active" && (p.target_name === server?.name || tokens(p.title).some((w) => tokens(incident.title).includes(w))));
  const relatedEvents = state.securityEvents.filter((e) => tokens(e.title).some((w) => tokens(incident.title).includes(w))).slice(0, 2);
  const evidence: IncidentInvestigation["evidence"] = [];
  const timeline: IncidentInvestigation["timeline"] = [{ at: incident.created_at ?? new Date(now).toISOString(), event: `Incident opened: ${incident.title}` }];
  if (incident.description) evidence.push({ source: "Incident record", fact: incident.description });
  if (incident.root_cause) evidence.push({ source: "Incident record", fact: `Documented root cause: ${incident.root_cause}` });
  if (server) {
    if (server.cpu_percent !== undefined) evidence.push({ source: "Latest server metric", fact: `${server.name}: CPU ${server.cpu_percent}%, memory ${server.memory_percent ?? "n/a"}%, disk ${server.disk_percent ?? "n/a"}%` });
    timeline.push({ at: new Date(now - DAY_MS).toISOString(), event: `Latest telemetry received from ${server.name}` });
  }
  for (const alert of relatedAlerts) {
    evidence.push({ source: "Alert engine", fact: `${alert.severity} ${alert.status} alert: ${alert.message}` });
    timeline.push({ at: alert.at, event: `Alert fired: ${alert.message}` });
  }
  for (const ev of relatedEvents) {
    evidence.push({ source: "Security event", fact: `${ev.title} (${ev.severity}, ${ev.status}, confidence ${ev.confidence}%)` });
  }
  for (const pred of relatedPredictions) evidence.push({ source: "AIRE predictive", fact: `${pred.title} — risk ${pred.risk_score}, confidence ${pred.confidence}%, horizon ${pred.horizon_hours}h` });
  if (evidence.length <= 1) evidence.push({ source: "AIRE", fact: "No additional telemetry is correlated with this incident yet — collect metrics and logs from the affected service." });

  const likelyCause = incident.root_cause
    ? incident.root_cause
    : relatedPredictions[0]
      ? relatedPredictions[0].title
      : server && (server.disk_percent ?? 0) >= 85
        ? `Resource exhaustion on ${server.name}: disk is at ${server.disk_percent}% and climbing`
        : server && (server.cpu_percent ?? 0) >= 75
          ? `Sustained CPU pressure on ${server.name} (${server.cpu_percent}%)`
          : relatedAlerts[0]
            ? `Triggered by alert: ${relatedAlerts[0].message}`
            : "Insufficient telemetry to determine a root cause — more data is required";

  const playbookMatches = state.playbooks.filter((p) => p.is_active && tokens(`${p.name} ${p.category} ${p.tags.join(" ")} ${p.trigger}`).some((w) => tokens(`${incident.title} ${likelyCause} ${relatedPredictions[0]?.recommended_action ?? ""}`).includes(w))).slice(0, 3);

  const recommended_steps: IncidentInvestigation["recommended_steps"] = [];
  if (server) recommended_steps.push({ title: `Verify ${server.name} resource headroom`, detail: `Check CPU (${server.cpu_percent ?? "n/a"}%), memory (${server.memory_percent ?? "n/a"}%) and disk (${server.disk_percent ?? "n/a"}%) against thresholds.`, priority: "Immediate" });
  if (relatedAlerts.length > 0) recommended_steps.push({ title: "Review and correlate related alerts", detail: `${relatedAlerts.length} alert(s) reference this service. Confirm which fired first to establish the causal chain.`, priority: "High" });
  if (relatedEvents.length > 0) recommended_steps.push({ title: "Involve Security Operations", detail: "A related security event exists — confirm whether the incident has a security dimension before remediation.", priority: "Immediate" });
  if (playbookMatches.length > 0) recommended_steps.push({ title: `Run the "${playbookMatches[0].name}" playbook`, detail: playbookMatches[0].description, priority: "High" });
  recommended_steps.push({ title: "Communicate status to stakeholders", detail: "Post an update to the incident channel with current impact, workaround and ETA.", priority: "Medium" });

  const confidence = round(clamp(0.6 + evidence.length * 0.05 + (relatedAlerts.length > 0 ? 0.08 : 0) + (relatedPredictions.length > 0 ? 0.06 : 0), 0.5, 0.95), 2);
  return {
    incident_id: incident.id,
    generated_at: new Date(now).toISOString(),
    engine: "PulseReason verified-facts analysis",
    confidence,
    summary: `${incident.title} is currently ${incident.status}${incident.severity ? ` at ${incident.severity} priority` : ""}. I correlated ${evidence.length} verified fact(s), ${relatedAlerts.length} alert(s) and ${relatedPredictions.length} prediction(s) to build this analysis.`,
    likely_cause: likelyCause,
    impact: server ? `Affects ${server.name} (${server.environment ?? "production"}). ${relatedAlerts.filter((a) => a.status !== "Resolved").length} active alert(s) remain open.` : "Impact scope has not been confirmed from the available telemetry.",
    evidence,
    timeline,
    recommended_steps,
    related_playbooks: playbookMatches.map((p) => ({ id: p.id, name: p.name, reason: `Matches ${p.category.toLowerCase()} symptoms in this incident.` })),
    related_predictions: relatedPredictions.map((p) => ({ id: p.id, title: p.title, risk_score: p.risk_score, confidence: p.confidence })),
  };
}

// ---------------------------------------------------------------------------
// Main dispatcher
// ---------------------------------------------------------------------------

export async function handlePlatformRequest(
  store: PlatformStore,
  req: PlatformRequest,
  ctx: PlatformContext,
): Promise<PlatformHttpResult | null> {
  const method = req.method.toUpperCase();
  const raw = req.path.split("/").filter(Boolean);
  const s = raw[0] === "api" ? raw.slice(1) : raw;
  const q = req.params;
  const b = req.body ?? {};
  const now = store.now();
  const actor = actorOf(req);
  const ok = (body: unknown, status = 200): PlatformHttpResult => ({ status, body });
  const root = s[0] ?? "";

  // ------------------------------------------------------------- command center
  if (root === "command-center") {
    requireStaff(req);
    if (s[1] === "overview" && s.length === 2 && method === "GET") return ok(store.commandCenterOverview(ctx));
    if (s[1] === "setup-guide" && s.length === 2 && method === "GET") return ok(store.setupGuide());
    if (s[1] === "setup-guide" && s.length === 4 && s[3] === "complete" && method === "POST") {
      requireWrite(req);
      return ok(store.toggleSetupStep(s[2], b.done === undefined ? true : Boolean(b.done)));
    }
    if (s[1] === "connectors" && s.length === 2 && method === "GET") return ok(store.connectors());
    if (s[1] === "simulate" && (s[2] === "attack" || s[2] === "stress") && s.length === 3 && method === "POST") {
      requireWrite(req);
      return ok(store.runSimulation(s[2], text(b.simulation_id), ctx, actor), 201);
    }
    if (s[1] === "simulations" && s.length === 2 && method === "GET") return ok(store.state.simulations);
    return null;
  }

  // -------------------------------------------------------------------- devices
  if (root === "devices") {
    requireStaff(req);
    if (s.length === 1 && method === "GET") return ok(store.listDevices(q));
    if (s[1] === "stats" && s.length === 2 && method === "GET") return ok(store.deviceStats());
    if (s[1] === "sync" && s.length === 2 && method === "POST") {
      requireWrite(req);
      return ok(store.syncDevices(actor));
    }
    if (s.length === 2 && method === "GET") return ok(store.state.devices.find((d) => d.id === s[1]) ?? (() => { throw new PlatformError(404, "Device not found"); })());
    if (s.length === 3 && s[2] === "action" && method === "POST") {
      requireWrite(req);
      return ok(store.deviceAction(s[1], text(b.action, "sync"), actor));
    }
    return null;
  }

  // ------------------------------------------------------------------- security
  if (root === "security") {
    requireStaff(req);
    if (s[1] === "overview" && s.length === 2 && method === "GET") return ok(store.securityOverview(ctx));
    if (s[1] === "events" && s.length === 2 && method === "GET") {
      let events = [...store.state.securityEvents];
      const status = q.get("status");
      const severity = q.get("severity");
      if (status && status !== "all") events = events.filter((e) => e.status === status);
      if (severity && severity !== "all") events = events.filter((e) => e.severity === severity);
      return ok(events.sort((a, b2) => new Date(b2.detected_at).getTime() - new Date(a.detected_at).getTime()));
    }
    if (s[1] === "events" && s.length === 4 && s[3] === "action" && method === "POST") {
      requireWrite(req);
      return ok(store.securityEventAction(s[2], text(b.action), actor, text(b.detail) || undefined));
    }
    if (s[1] === "assessment" && s.length === 2 && method === "GET") return ok(store.securityAssessment());
    if (s[1] === "assessment" && s[2] === "scan" && s.length === 3 && method === "POST") {
      requireWrite(req);
      return ok(store.securityAssessment());
    }
    if (s[1] === "indicators" && s.length === 2 && method === "GET") return ok(store.securityOverview(ctx).indicators);
    return null;
  }

  // ----------------------------------------------------- compliance & governance
  if (root === "compliance") {
    requireStaff(req);
    if (s[1] === "overview" && s.length === 2 && method === "GET") return ok(store.complianceOverview());
    if (s[1] === "controls" && s.length === 3 && method === "PATCH") {
      requireWrite(req);
      return ok(store.updateControl(s[2], { status: b.status === undefined ? undefined : String(b.status), remediation_plan: b.remediation_plan === undefined ? undefined : (b.remediation_plan === null ? null : String(b.remediation_plan)), owner: b.owner === undefined ? undefined : (b.owner === null ? null : String(b.owner)) }, actor));
    }
    if (s[1] === "controls" && s.length === 4 && s[3] === "remediate" && method === "POST") {
      requireWrite(req);
      return ok(store.remediateControl(s[2], actor, text(b.plan) || undefined));
    }
    return null;
  }

  if (root === "governance") {
    requireStaff(req);
    if (s[1] === "risks" && s.length === 2 && method === "GET") return ok(store.riskOverview());
    if (s[1] === "risks" && s.length === 2 && method === "POST") {
      requireWrite(req);
      return ok(store.createRisk(b, actor), 201);
    }
    if (s[1] === "risks" && s.length === 3 && method === "PATCH") {
      requireWrite(req);
      return ok(store.updateRisk(s[2], b));
    }
    if (s[1] === "risks" && s.length === 3 && method === "DELETE") {
      requireAdmin(req);
      return ok(store.deleteRisk(s[2]));
    }
    if (s[1] === "policies" && s.length === 2 && method === "GET") return ok(store.state.policies);
    if (s[1] === "policies" && s.length === 4 && s[3] === "review" && method === "POST") {
      requireWrite(req);
      return ok(store.reviewPolicy(s[2], actor));
    }
    return null;
  }

  // ------------------------------------------------------------------- patching
  if (root === "patching") {
    requireStaff(req);
    if (s[1] === "overview" && s.length === 2 && method === "GET") return ok(store.patchingOverview(ctx));
    if (s[1] === "patches" && s.length === 2 && method === "POST") {
      requireWrite(req);
      return ok(store.createPatch(b), 201);
    }
    if (s[1] === "patches" && s.length === 4 && s[3] === "approve" && method === "POST") {
      requireWrite(req);
      return ok(store.approvePatch(s[2]));
    }
    if (s[1] === "deployments" && s.length === 2 && method === "POST") {
      requireWrite(req);
      return ok(store.createDeployment(b, actor), 201);
    }
    if (s[1] === "deployments" && s.length === 4 && s[3] === "start" && method === "POST") {
      requireWrite(req);
      return ok(store.startDeployment(s[2]));
    }
    if (s[1] === "deployments" && s.length === 4 && s[3] === "rollback" && method === "POST") {
      requireWrite(req);
      return ok(store.rollbackDeployment(s[2], actor));
    }
    return null;
  }

  // -------------------------------------------------------------------- copilot
  if (root === "copilot") {
    requireStaff(req);
    if (s[1] === "status" && s.length === 2 && method === "GET") return ok(store.copilotStatus());
    if (s[1] === "chat" && s.length === 2 && method === "POST") return ok(await store.copilotChat(text(b.message), ctx));
    return null;
  }

  // ----------------------------------------------------------------------- AIRE
  if (root === "aire") {
    requireStaff(req);
    if (s[1] === "overview" && s.length === 2 && method === "GET") return ok(store.aireOverview());
    if (s[1] === "autonomy" && s.length === 2 && method === "PATCH") return ok(store.setAutonomy(text(b.mode), actor));
    if (s[1] === "events" && s.length === 4 && (s[3] === "approve" || s[3] === "reject") && method === "POST") {
      requireWrite(req);
      return ok(store.aireEventAction(s[2], s[3], actor));
    }
    if (s[1] === "predictions" && s.length === 2 && method === "GET") return ok(store.listPredictions(q));
    if (s[1] === "predictions" && s.length === 4 && s[3] === "action" && method === "POST") {
      requireWrite(req);
      return ok(store.predictionAction(s[2], text(b.action), actor));
    }
    if (s[1] === "playbooks" && s.length === 2 && method === "GET") return ok(store.listPlaybooks());
    if (s[1] === "playbooks" && s.length === 2 && method === "POST") {
      requireWrite(req);
      return ok(store.createPlaybook(b, actor), 201);
    }
    if (s[1] === "playbooks" && s.length === 3 && method === "PATCH") {
      requireWrite(req);
      return ok(store.updatePlaybook(s[2], b));
    }
    if (s[1] === "playbooks" && s.length === 3 && method === "DELETE") {
      requireWrite(req);
      return ok(store.deletePlaybook(s[2]));
    }
    if (s[1] === "playbooks" && s.length === 4 && s[3] === "execute" && method === "POST") {
      requireWrite(req);
      return ok(store.executePlaybook(s[2], { target: text(b.target) || undefined, incident_id: b.incident_id ? String(b.incident_id) : null }, actor), 201);
    }
    if (s[1] === "executions" && s.length === 2 && method === "GET") return ok(store.listExecutions());
    if (s[1] === "executions" && s.length === 4 && s[3] === "approve" && method === "POST") {
      requireWrite(req);
      return ok(store.approveExecution(s[2], actor));
    }
    if (s[1] === "learning" && s.length === 2 && method === "GET") return ok(store.learningOverview());
    if (s[1] === "feedback" && s.length === 2 && method === "POST") return ok(store.submitFeedback(b, actor), 201);
    return null;
  }

  // ------------------------------------------------------------------- maturity
  if (root === "maturity") {
    requireStaff(req);
    if (s.length === 1 && method === "GET") return ok(store.maturityOverview());
    if (s[1] === "assess" && s.length === 2 && method === "POST") return ok(store.submitMaturity(b), 201);
    return null;
  }

  // ------------------------------------------------------------------------ MSP
  if (root === "msp") {
    requireStaff(req);
    if (s[1] === "overview" && s.length === 2 && method === "GET") return ok(store.mspOverview());
    if (s[1] === "tenants" && s.length === 2 && method === "POST") {
      requireWrite(req);
      return ok(store.createTenant(b), 201);
    }
    if (s[1] === "tenants" && s.length === 3 && method === "PATCH") {
      requireWrite(req);
      return ok(store.updateTenant(s[2], b));
    }
    if (s[1] === "branding" && s.length === 2 && method === "GET") return ok(store.branding());
    if (s[1] === "branding" && s.length === 2 && method === "PATCH") {
      requireAdmin(req);
      return ok(store.updateBranding(b));
    }
    if (s[1] === "invoices" && s.length === 2 && method === "POST") {
      requireWrite(req);
      return ok(store.createInvoice(b), 201);
    }
    if (s[1] === "invoices" && s.length === 4 && s[3] === "pay" && method === "POST") {
      requireWrite(req);
      return ok(store.payInvoice(s[2]));
    }
    return null;
  }

  // --------------------------------------------------------------- integrations
  if (root === "integrations") {
    requireStaff(req);
    if (s.length === 1 && method === "GET") return ok(store.marketplaceOverview());
    if (s.length === 3 && method === "POST" && s[2] === "connect") {
      requireWrite(req);
      return ok(store.connectIntegration(s[1], b, actor));
    }
    if (s.length === 3 && method === "POST" && s[2] === "disconnect") {
      requireWrite(req);
      return ok(store.disconnectIntegration(s[1]));
    }
    if (s.length === 3 && method === "POST" && s[2] === "sync") {
      requireWrite(req);
      return ok(store.syncIntegration(s[1]));
    }
    return null;
  }

  // ----------------------------------------------------------------------- cost
  if (root === "cost") {
    requireStaff(req);
    if (s[1] === "overview" && s.length === 2 && method === "GET") return ok(store.costOverview());
    if (s[1] === "analyze" && s.length === 2 && method === "POST") {
      requireWrite(req);
      return ok(store.analyzeCost());
    }
    if (s[1] === "findings" && s.length === 4 && s[3] === "action" && method === "POST") {
      requireWrite(req);
      return ok(store.costAction(s[2], text(b.action)));
    }
    return null;
  }

  // --------------------------------------------------------------- benchmarking
  if (root === "benchmarking") {
    requireStaff(req);
    if (s.length === 1 && method === "GET") return ok(store.benchmarkOverview(ctx));
    return null;
  }

  // ----------------------------------------------------------------- cloud sync
  if (root === "cloud-sync") {
    requireStaff(req);
    if (s.length === 1 && method === "GET") return ok(store.cloudSyncOverview());
    if (s[1] === "connections" && s.length === 2 && method === "POST") {
      requireWrite(req);
      return ok(store.connectCloud(b, actor), 201);
    }
    if (s[1] === "connections" && s.length === 4 && s[3] === "sync" && method === "POST") {
      requireWrite(req);
      return ok(store.syncCloud(s[2], actor), 201);
    }
    if (s[1] === "connections" && s.length === 4 && s[3] === "disconnect" && method === "POST") {
      requireWrite(req);
      return ok(store.disconnectCloud(s[2]));
    }
    if (s[1] === "connections" && s.length === 3 && method === "DELETE") {
      requireAdmin(req);
      return ok(store.deleteCloud(s[2]));
    }
    return null;
  }

  // -------------------------------------------------------------------- runbooks
  if (root === "runbooks") {
    requireStaff(req);
    if (s[1] === "operations" && s.length === 2 && method === "GET") return ok(store.runbookOperations());
    if (s[1] === "requests" && s.length === 2 && method === "GET") return ok(store.listRunbookRequests());
    if (s[1] === "requests" && s.length === 2 && method === "POST") return ok(store.submitRunbook(b, actor), 201);
    if (s[1] === "requests" && s.length === 4 && s[3] === "approve" && method === "POST") return ok(store.approveRunbook(s[2], actor));
    if (s[1] === "requests" && s.length === 4 && s[3] === "execute" && method === "POST") return ok(store.executeRunbook(s[2], actor));
    return null;
  }

  // ------------------------------------------- ticket triage / AI investigation
  if (root === "tickets" && s.length === 3 && s[2] === "triage" && method === "POST") {
    requireStaff(req);
    return ok(triageTicket(s[1], ctx, now));
  }
  if (root === "incidents" && s.length === 3 && s[2] === "ai-investigate" && method === "POST") {
    requireStaff(req);
    return ok(incidentInvestigationWithStore(store, s[1], ctx, now));
  }
  if (root === "incidents" && s.length === 3 && s[2] === "investigate" && method === "POST") {
    requireStaff(req);
    return ok(incidentInvestigationWithStore(store, s[1], ctx, now));
  }

  void avg;
  void DAY_MS;
  return null;
}

function incidentInvestigationWithStore(store: PlatformStore, id: string, ctx: PlatformContext, now: number): IncidentInvestigation {
  return investigateIncidentMvp(id, ctx, store, now);
}

export { PlatformError };
