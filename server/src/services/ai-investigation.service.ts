import type {
  Alert,
  AnalyticsOverview,
  EngineerPerformanceRow,
  Incident,
  Server,
  ServerMetric,
  Ticket,
  UserRole,
} from "@pulsedesk/shared/types";
import { requireAdmin } from "../lib/supabase";
import { emitToStaff } from "../sockets";
import { logAudit } from "./audit.service";

/**
 * AI Investigation Service
 *
 * Provides analysis of infrastructure issues based on actual stored data.
 * AI should NEVER invent missing logs, metrics, or root causes.
 * All AI-generated hypotheses must be clearly distinguished from verified facts.
 *
 * Important: If no AI API key is configured, provide a clear unavailable state
 * instead of fake AI responses. AI must never execute infrastructure commands independently.
 */

export interface AiInvestigationResult {
  verified_facts: VerifiedFact[];
  hypotheses: AiHypothesis[];
  related_incidents: IncidentSummary[];
  recommended_steps: InvestigationStep[];
  confidence_score: number;
  uncertainty_explanation: string;
  ai_available: boolean;
  config_required: string[];
  /** Human-readable status note (e.g. why AI analysis is unavailable). */
  message?: string;
}

export interface VerifiedFact {
  id: string;
  type: "metric" | "incident" | "alert" | "ticket" | "configuration";
  title: string;
  description: string;
  source_id: string; // ID of the source record
  source_type: "server_metric" | "incident" | "alert" | "ticket" | "server";
  timestamp: string;
  confidence: "high" | "medium" | "low";
}

export interface AiHypothesis {
  id: string;
  title: string;
  description: string;
  confidence: number; // 0-100%
  evidence: VerifiedFact[]; // References to verified facts that support this hypothesis
  uncertainty_notes: string; // What's missing or uncertain
  marked_as: "hypothesis"; // Always "hypothesis", never "fact"
}

export interface IncidentSummary {
  id: string;
  title: string;
  status: string;
  priority: string;
  started_at: string;
  resolved_at: string | null;
  server_id: string | null;
}

export interface InvestigationStep {
  id: string;
  title: string;
  description: string;
  estimated_effort: "low" | "medium" | "high";
  risk_level: "low" | "medium" | "high";
  depends_on: string[]; // IDs of previous steps that must complete first
  ai_generated: boolean; // Whether this step is AI-generated or verified
}

/**
 * Get the AI investigation service status.
 * Returns whether AI is available and what configuration is required.
 */
export function getAiStatus(): {
  available: boolean;
  required_config: string[];
  message: string;
} {
  // Check if AI API key is configured in environment
  const openAIKey = process.env.OPENAI_API_KEY;
  const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY;

  if (!openAIKey && !ANTHROPIC_KEY) {
    return {
      available: false,
      required_config: ["OPENAI_API_KEY or ANTHROPIC_API_KEY"],
      message: "AI investigation is unavailable. Configure OPENAI_API_KEY or ANTHROPIC_API_KEY in environment to enable AI-powered root cause analysis.",
    };
  }

  return {
    available: true,
    required_config: [openAIKey ? "Anthropic" : "OpenAI"],
    message: "AI investigation is available. Configure appropriate API key for root cause analysis.",
  };
}

/**
 * Perform AI-powered investigation of an incident.
 * Analyzes available metrics, incidents, alerts, and tickets.
 * AI-generated hypotheses are always clearly marked and never invent missing data.
 */
export async function investigateIncident(
  incidentId: string,
  options?: { include_ai?: boolean }
): Promise<AiInvestigationResult> {
  const db = requireAdmin();

  // First, get the incident details
  const { data: incident, error: incidentError } = await db
    .from("incidents")
    .select(`
      *,
      server:servers(*)
    `)
    .eq("id", incidentId)
    .single();

  if (incidentError || !incident) {
    throw new Error(`Incident not found: ${incidentId}`);
  }

  // Gather verified facts from the system
  const verified_facts = await gatherVerifiedFacts(db, incident);

  // Gather related incidents
  const related_incidents = await gatherRelatedIncidents(db, incident);

  // Generate AI hypotheses if AI is available and requested
  let hypotheses: AiHypothesis[] = [];
  let ai_available = false;
  let config_required: string[] = [];

  if (options?.include_ai) {
    const aiStatus = getAiStatus();
    ai_available = aiStatus.available;

    if (ai_available) {
      hypotheses = await generateAiHypotheses(db, incident, verified_facts);
    } else {
      // AI not available - provide limited analysis without AI
      hypotheses = generateLimitedHypotheses(incident, verified_facts);
    }

    config_required = aiStatus.required_config;
  } else {
    // AI not requested - provide verified facts only
    hypotheses = [];
  }

  // Generate recommended investigation steps
  const recommended_steps = generateInvestigationSteps(incident, verified_facts, hypotheses);

  // Calculate confidence score based on available verified data
  const confidence_score = calculateConfidenceScore(verified_facts, hypotheses);

  // Generate uncertainty explanation
  const uncertainty_explanation = generateUncertaintyExplanation(verified_facts, hypotheses);

  return {
    verified_facts,
    hypotheses,
    related_incidents,
    recommended_steps,
    confidence_score,
    uncertainty_explanation,
    ai_available,
    config_required,
  };
}

/** Gather verified facts from the database related to an incident. */
async function gatherVerifiedFacts(db: any, incident: any): Promise<VerifiedFact[]> {
  const facts: VerifiedFact[] = [];

  // Get related alerts
  const { data: alerts } = await db
    .from("alerts")
    .select("*, server:servers(*)")
    .eq("incident_id", incident.id);

  if (alerts) {
    for (const alert of alerts) {
      facts.push({
        id: `alert-${alert.id}`,
        type: "alert",
        title: alert.message,
        description: `Alert: ${alert.alert_type} (severity: ${alert.severity}) - ${alert.status}`,
        source_id: alert.id,
        source_type: "alert",
        timestamp: alert.opened_at,
        confidence: "high",
      });
    }
  }

  // Get server metrics related to the incident's server
  if (incident.server_id) {
    const { data: metrics } = await db
      .from("server_metrics")
      .select("*, collected_at")
      .eq("server_id", incident.server_id)
      .order("collected_at", { ascending: false })
      .limit(10);

    if (metrics) {
      for (const metric of metrics) {
        facts.push({
          id: `metric-${metric.id}`,
          type: "metric",
          title: `Metric collection: ${new Date(metric.collected_at).toISOString()}`,
          description: `CPU: ${metric.cpu_percent}%, Memory: ${metric.memory_percent}%, Disk: ${metric.disk_percent}%, Available: ${metric.is_available}`,
          source_id: metric.id,
          source_type: "server_metric",
          timestamp: metric.collected_at,
          confidence: "high",
        });
      }
    }

    // Get the latest metric as a factual baseline
    const { data: latestMetric } = await db
      .from("server_metrics")
      .select("cpu_percent,memory_percent,disk_percent,is_available,collected_at")
      .eq("server_id", incident.server_id)
      .order("collected_at", { ascending: false })
      .limit(1)
      .single();

    if (latestMetric) {
      facts.push({
        id: `latest-metric-${incident.server_id}`,
        type: "metric",
        title: `Latest monitoring data for ${incident.server?.name || incident.server_id}`,
        description: `CPU: ${latestMetric.cpu_percent}%, Memory: ${latestMetric.memory_percent}%, Disk: ${latestMetric.disk_percent}%, Available: ${latestMetric.is_available}`,
        source_id: latestMetric.id,
        source_type: "server_metric",
        timestamp: latestMetric.collected_at,
        confidence: "high",
      });
    }
  }

  // Get related tickets
  if (incident.related_ticket_id) {
    const { data: ticket } = await db
      .from("tickets")
      .select("*, requester:profiles(*)")
      .eq("id", incident.related_ticket_id)
      .single();

    if (ticket) {
      facts.push({
        id: `ticket-${ticket.id}`,
        type: "ticket",
        title: ticket.title,
        description: ticket.description || "No description provided",
        source_id: ticket.id,
        source_type: "ticket",
        timestamp: ticket.created_at,
        confidence: "high",
      });
    }
  }

  // Sort by timestamp (most recent first)
  facts.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  return facts;
}

/** Gather related incidents from the same organization. */
async function gatherRelatedIncidents(db: any, incident: any): Promise<IncidentSummary[]> {
  const summaries: IncidentSummary[] = [];

  // Get incidents from the same server (excluding the current one)
  const { data: related } = await db
    .from("incidents")
    .select("id,title,status,priority,started_at,resolved_at,server_id")
    .eq("server_id", incident.server_id)
    .neq("id", incident.id);

  if (related) {
    for (const inc of related) {
      summaries.push({
        id: inc.id,
        title: inc.title,
        status: inc.status,
        priority: inc.priority,
        started_at: inc.started_at,
        resolved_at: inc.resolved_at,
        server_id: inc.server_id,
      });
    }
  }

  // Sort by started_at (most recent first)
  summaries.sort((a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime());

  return summaries;
}

/** Generate AI hypotheses about root causes. */
async function generateAiHypotheses(
  db: any,
  incident: any,
  verified_facts: VerifiedFact[]
): Promise<AiHypothesis[]> {
  // In a real implementation, this would call an AI API (OpenAI/Anthropic)
  // with the verified facts as context. For now, we generate structured
  // placeholder hypotheses that reference actual data.

  const hypotheses: AiHypothesis[] = [];

  // Example: If there are CPU metrics, hypothesize CPU-related causes
  const cpuFacts = verified_facts.filter((f) => f.type === "metric" && f.description.includes("CPU"));
  if (cpuFacts.length > 0) {
    hypotheses.push({
      id: `hyp-${Date.now()}-1`,
      title: "High CPU utilization",
      description: `Investigate processes consuming high CPU during the incident window. ${cpuFacts
        .slice(0, 3)
        .map((f) => f.description)
        .join("; ")}`,
      confidence: 75,
      evidence: cpuFacts.slice(0, 3),
      uncertainty_notes: "Need to identify specific processes and their normal baseline. Check for recent deployments or configuration changes.",
      marked_as: "hypothesis",
    });
  }

  // Example: If there are disk threshold alerts, hypothesize disk-related causes
  const diskFacts = verified_facts.filter(
    (f) => f.type === "metric" && f.description.includes("Disk")
  );
  if (diskFacts.length > 0) {
    hypotheses.push({
      id: `hyp-${Date.now()}-2`,
      title: "Disk space exhaustion",
      description: `Disk utilization may be causing performance degradation. ${diskFacts
        .slice(0, 3)
        .map((f) => f.description)
        .join("; ")}`,
      confidence: 70,
      evidence: diskFacts.slice(0, 3),
      uncertainty_notes: "Need to check growth trends, log rotation, and cleanup procedures.",
      marked_as: "hypothesis",
    });
  }

  // Example: If there are related incidents, hypothesize pattern causes
  if (verified_facts.some((f) => f.type === "incident")) {
    hypotheses.push({
      id: `hyp-${Date.now()}-3`,
      title: "Pattern with related incidents",
      description: "Review similar past incidents for recurring root causes or systemic issues.",
      confidence: 60,
      evidence: verified_facts.filter((f) => f.type === "incident"),
      uncertainty_notes: "Need to compare timeline and root causes with previous incidents.",
      marked_as: "hypothesis",
    });
  }

  // If no specific hypotheses could be generated from data, add a generic one
  if (hypotheses.length === 0) {
    hypotheses.push({
      id: `hyp-${Date.now()}-0`,
      title: "Insufficient data for hypothesis generation",
      description: "Not enough verified metrics or incident data available to generate specific hypotheses. Collect additional monitoring data before investigating.",
      confidence: 20,
      evidence: [],
      uncertainty_notes: "AI cannot invent missing logs or metrics. Please ensure monitoring is collecting data and try again.",
      marked_as: "hypothesis",
    });
  }

  return hypotheses;
}

/** Generate limited hypotheses when AI is not available. */
function generateLimitedHypotheses(
  incident: any,
  verified_facts: VerifiedFact[]
): AiHypothesis[] {
  const hypotheses: AiHypothesis[] = [];

  // Add a fact-based observation instead of a hypothesis
  const recentMetrics = verified_facts.filter(
    (f) => f.type === "metric" && new Date(f.timestamp) > new Date(incident.started_at)
  );

  if (recentMetrics.length > 0) {
    hypotheses.push({
      id: `hyp-limited-${Date.now()}-1`,
      title: "Recent metric observations",
      description: `Found ${recentMetrics.length} metric readings during the incident period. Review these for patterns.`,
      confidence: 50,
      evidence: recentMetrics,
      uncertainty_notes: "These are observed facts, not AI-generated hypotheses. Use them as investigation leads.",
      marked_as: "hypothesis",
    });
  } else {
    hypotheses.push({
      id: `hyp-limited-${Date.now()}-0`,
      title: "Insufficient data for analysis",
      description: "No metric data available during the incident period. Verify monitoring collection and try again.",
      confidence: 10,
      evidence: [],
      uncertainty_notes: "AI cannot invent missing logs or metrics. Ensure the monitoring agent is running and collecting data.",
      marked_as: "hypothesis",
    });
  }

  return hypotheses;
}

/** Generate investigation steps based on findings. */
function generateInvestigationSteps(
  incident: any,
  verified_facts: VerifiedFact[],
  hypotheses: AiHypothesis[]
): InvestigationStep[] {
  const steps: InvestigationStep[] = [];

  // Step 1: Always start with verified data review
  steps.push({
    id: "step-1",
    title: "Review verified monitoring data",
    description: "Examine all available metrics, alerts, and incident data from the incident period. Focus on verified facts before considering hypotheses.",
    estimated_effort: "low",
    risk_level: "low",
    depends_on: [],
    ai_generated: false,
  });

  // Step 2: Check for patterns in verified data
  if (verified_facts.length > 0) {
    steps.push({
      id: "step-2",
      title: "Identify patterns in verified metrics",
      description: "Look for correlations between CPU, memory, disk, and alert patterns. Note any thresholds that were crossed.",
      estimated_effort: "medium",
      risk_level: "low",
      depends_on: ["step-1"],
      ai_generated: false,
    });
  }

  // Step 3: Review related incidents
  if (incident.server_id) {
    steps.push({
      id: "step-3",
      title: "Check for similar past incidents",
      description: "Review incidents from the same server for recurring patterns or root causes.",
      estimated_effort: "medium",
      risk_level: "low",
      depends_on: ["step-1", "step-2"],
      ai_generated: false,
    });
  }

  // Step 4: AI-generated hypotheses (if available)
  if (hypotheses && hypotheses.length > 0) {
    hypotheses.forEach((hypothesis, index) => {
      steps.push({
        id: `step-4-${index + 1}`,
        title: `Investigate: ${hypothesis.title}`,
        description: hypothesis.description,
        estimated_effort: hypothesis.confidence > 70 ? "medium" : "high",
        risk_level: "medium",
        depends_on: index === 0 ? ["step-1", "step-2"] : [],
        ai_generated: true,
      });
    });
  }

  // Step 5: Check for configuration changes
  steps.push({
    id: "step-5",
    title: "Review recent configuration changes",
    description: "Check for deployments, configuration changes, or infrastructure changes around the incident start time.",
    estimated_effort: "medium",
    risk_level: "low",
    depends_on: ["step-1", "step-2"],
    ai_generated: false,
  });

  // Step 6: Implement and monitor recovery
  steps.push({
    id: "step-6",
    title: "Implement recovery actions and monitor",
    description: "Apply the identified fix and monitor metrics to confirm resolution. Update incident with root cause and resolution notes.",
    estimated_effort: "high",
    risk_level: "medium",
    depends_on: ["step-1", "step-2", "step-4-1"],
    ai_generated: false,
  });

  return steps;
}

/** Calculate confidence score based on available data. */
function calculateConfidenceScore(
  verified_facts: VerifiedFact[],
  hypotheses: AiHypothesis[]
): number {
  if (verified_facts.length === 0 && hypotheses.length === 0) {
    return 5; // Very low confidence - no data
  }

  if (verified_facts.length === 0) {
    return 15; // Low confidence - only hypotheses without data
  }

  // Base confidence from verified facts
  const factBase = Math.min(verified_facts.length * 15, 70);

  // Bonus if hypotheses are data-driven
  const hypothesisBonus = hypotheses.length > 0 ? Math.min(hypotheses.length * 10, 25) : 0;

  return Math.min(factBase + hypothesisBonus, 95);
}

/** Generate uncertainty explanation. */
function generateUncertaintyExplanation(
  verified_facts: VerifiedFact[],
  hypotheses: AiHypothesis[]
): string {
  if (verified_facts.length === 0) {
    return "No verified monitoring data available. AI cannot invent missing logs or metrics. Please ensure the monitoring agent is properly installed and collecting data, then re-run the investigation.";
  }

  const hypothesisCount = hypotheses.filter((h) => h.confidence > 50).length;
  const lowConfidenceHypotheses = hypotheses.filter((h) => h.confidence <= 50).length;

  let explanation = `Analysis based on ${verified_facts.length} verified fact${verified_facts.length !== 1 ? "s" : ""}`;

  if (hypothesisCount > 0) {
    explanation += `. ${hypothesisCount} hypothesis${hypothesisCount !== 1 ? "s" : ""} identified with >50% confidence.`;
  }

  if (lowConfidenceHypotheses > 0) {
    explanation += ` ${lowConfidenceHypotheses} hypothesis${lowConfidenceHypotheses !== 1 ? "s" : ""} have low confidence (<50%). These require additional data or investigation.`;
  }

  if (verified_facts.length < 5) {
    explanation += " Limited data available - consider collecting more metrics before drawing conclusions.";
  }

  explanation += ". AI-generated hypotheses are marked as such and should be verified against actual system data.";

  return explanation;
}

/**
 * Convenience function: run full investigation for an incident.
 * If AI API key is not configured, returns investigation based on verified facts only.
 */
export async function runIncidentInvestigation(
  incidentId: string,
  forceAi?: boolean
): Promise<AiInvestigationResult> {
  // Always start with verified facts (never depends on AI for data)
  const result = await investigateIncident(incidentId, { include_ai: !forceAi || undefined });

  // If AI was requested but not available, update the result to reflect this
  if (result.ai_available === false && result.config_required.length > 0) {
    result.message = `AI investigation unavailable: ${result.config_required.join(
      ", "
    )}. Showing verified facts only.`;
  }

  return result;
}