import { Link } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  Bot,
  Boxes,
  BrainCircuit,
  CheckCircle2,
  Database,
  Eye,
  Gauge,
  Layers,
  Lightbulb,
  MonitorSmartphone,
  Radio,
  ShieldCheck,
  Sparkles,
  Workflow,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { PageHeader } from "../../components/common/PageHeader";
import { Card, SectionTitle } from "../../components/common/Card";

interface Layer {
  name: string;
  tagline: string;
  description: string;
  icon: LucideIcon;
  items: string[];
  links: Array<{ label: string; to: string }>;
}

const LAYERS: Layer[] = [
  {
    name: "Data",
    tagline: "Unified, trusted telemetry",
    description: "Every signal — endpoints, servers, cloud directories, tickets, security events and spend — normalised into one live operational graph per tenant.",
    icon: Database,
    items: ["Device & server telemetry", "Microsoft 365 and Google Workspace sync", "Security events, indicators and CVEs", "Ticket, incident and SLA history", "Licence, cloud and SaaS spend"],
    links: [
      { label: "Device Management", to: "/devices" },
      { label: "Cloud Sync", to: "/cloud-sync" },
    ],
  },
  {
    name: "Intelligence",
    tagline: "Reasoning over verified facts",
    description: "PulseReason correlates the data graph to explain what is happening, predict what happens next and recommend the safest action — grounded in your live data.",
    icon: BrainCircuit,
    items: ["Predictive failure scoring", "Anomaly and risk detection", "Ticket triage and classification", "Root-cause correlation", "Security posture scoring"],
    links: [
      { label: "Predictive Alerts", to: "/aire/predictions" },
      { label: "Cybersecurity Assessment", to: "/security" },
    ],
  },
  {
    name: "Orchestration",
    tagline: "Safe, auditable automation",
    description: "AIRE turns intelligence into action — from self-healing capacity fixes to endpoint isolation — with human-in-the-loop approval gates and a full audit trail.",
    icon: Workflow,
    items: ["Remediation playbooks", "Supervised & autonomous modes", "Approval workflows", "Approved runbook operations", "Rollback-aware patch rings"],
    links: [
      { label: "AIRE Dashboard", to: "/aire" },
      { label: "Runbooks", to: "/runbooks" },
      { label: "Patch Management", to: "/patching" },
    ],
  },
  {
    name: "Experience",
    tagline: "One conversational surface",
    description: "Every persona works from the same intelligence — IT teams, employees, security analysts, MSP account managers and executives — through chat, dashboards and portals.",
    icon: MonitorSmartphone,
    items: ["Copilot for IT teams", "Self-service portal for employees", "Executive Power BI dashboards", "MSP multi-tenant console", "Branded customer portal"],
    links: [
      { label: "PulseDesk Copilot", to: "/copilot" },
      { label: "MSP Dashboard", to: "/msp" },
      { label: "Power BI Analytics", to: "/power-bi" },
    ],
  },
];

interface Product {
  name: string;
  role: string;
  description: string;
  icon: LucideIcon;
  to: string;
  cta: string;
  tint: string;
}

const PRODUCTS: Product[] = [
  { name: "PulseSense", role: "Sense", description: "Continuous discovery and health sensing across endpoints, servers, cloud directories and networks. Powers device health, risk scores and live monitoring.", icon: Radio, to: "/devices", cta: "Open Device Management", tint: "#60a5fa" },
  { name: "PulseDetect", role: "Detect", description: "Security event stream with MITRE ATT&CK mapping, zero-trust pillars, threat indicators and vulnerability assessment — backed by Mythos 8-layer defense.", icon: ShieldCheck, to: "/security", cta: "Open Security Ops", tint: "#f87171" },
  { name: "PulseFlow", role: "Act", description: "AIRE orchestration engine that runs remediation playbooks, predictive alerts and self-heals with supervised approval gates before anything changes.", icon: Workflow, to: "/aire", cta: "Open AIRE", tint: "#a78bfa" },
  { name: "PulseChat", role: "Converse", description: "PulseDesk Copilot answers questions from live data, diagnoses servers, drafts review-only scripts and raises tickets conversationally.", icon: Bot, to: "/copilot", cta: "Talk to Copilot", tint: "#22d3ee" },
  { name: "PulseScore", role: "Benchmark", description: "Managed Readiness Index, compliance readiness, Gartner-style maturity scoring and industry benchmarking that turn operations into board-ready metrics.", icon: Gauge, to: "/maturity", cta: "Run maturity assessment", tint: "#fbbf24" },
  { name: "PulsePortal", role: "Engage", description: "Branded MSP and customer-facing portals with multi-tenant dashboards, tenant billing and white-label support experience.", icon: MonitorSmartphone, to: "/msp", cta: "Open MSP Dashboard", tint: "#34d399" },
];

const LOOP: Array<{ step: string; title: string; description: string; icon: LucideIcon; to: string }> = [
  { step: "01", title: "Sense", description: "Collect telemetry and context from every endpoint, server, cloud directory and service desk queue.", icon: Eye, to: "/devices" },
  { step: "02", title: "Decide", description: "PulseReason explains what is happening, predicts what comes next and ranks the safest next action.", icon: Lightbulb, to: "/aire/predictions" },
  { step: "03", title: "Act", description: "AIRE executes approved playbooks, isolates threats and notifies the right people with full audit trails.", icon: Sparkles, to: "/aire/playbooks" },
  { step: "04", title: "Verify", description: "Outcomes are measured against SLAs, compliance controls and security posture in real time.", icon: CheckCircle2, to: "/command-center" },
  { step: "05", title: "Improve", description: "Feedback and resolution history retrain the models and sharpen the next loop's recommendations.", icon: BarChart3, to: "/aire/learning" },
];

export default function Aideo() {
  return (
    <div>
      <PageHeader
        hero
        title="AIDEO"
        subtitle="PulseDesk's AI-native operating model: Data and Intelligence feeding Orchestration, delivered through Experience — arranged as a continuous Sense → Decide → Act → Verify → Improve loop."
        actions={
          <>
            <Link to="/command-center" className="btn-ghost">
              <Layers size={15} /> Command Center
            </Link>
            <Link to="/copilot" className="btn">
              <Bot size={15} /> Ask Copilot
            </Link>
          </>
        }
      />

      <div className="mb-6 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {LAYERS.map((layer, index) => {
          const Icon = layer.icon;
          return (
            <Card key={layer.name} hoverLift className="relative flex flex-col gap-3 overflow-hidden">
              <span className="absolute right-3 top-2 font-display text-4xl font-bold text-muted/10">0{index + 1}</span>
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-accent/10 text-accent">
                  <Icon size={18} />
                </span>
                <div>
                  <h2 className="font-display text-[15px] font-bold">{layer.name}</h2>
                  <p className="text-[11px] font-medium text-muted">{layer.tagline}</p>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-muted">{layer.description}</p>
              <ul className="space-y-1.5">
                {layer.items.map((item) => (
                  <li key={item} className="flex items-start gap-2 text-xs">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent" />
                    {item}
                  </li>
                ))}
              </ul>
              <div className="mt-auto flex flex-wrap gap-1.5 pt-2">
                {layer.links.map((link) => (
                  <Link key={link.to} to={link.to} className="chip inline-flex items-center gap-1 hover:border-accent/60">
                    {link.label} <ArrowRight size={11} />
                  </Link>
                ))}
              </div>
            </Card>
          );
        })}
      </div>

      <div className="mb-6">
        <SectionTitle action={<span className="text-[11px] text-muted">Sense → Decide → Act → Verify → Improve</span>}>The continuous loop</SectionTitle>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {LOOP.map((item, index) => {
            const Icon = item.icon;
            return (
              <Link key={item.step} to={item.to} className="card group flex flex-col gap-2 transition-all hover:-translate-y-0.5 hover:border-accent/50">
                <div className="flex items-center justify-between">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-accent/10 text-accent">
                    <Icon size={16} />
                  </span>
                  <span className="font-display text-[11px] font-bold tracking-wider text-muted">{item.step}</span>
                </div>
                <h3 className="text-[14px] font-semibold group-hover:text-accent">{item.title}</h3>
                <p className="text-xs leading-relaxed text-muted">{item.description}</p>
                {index < LOOP.length - 1 ? (
                  <span className="hidden text-accent/50 lg:absolute lg:-right-2.5 lg:top-1/2 lg:block lg:-translate-y-1/2">
                    <ArrowRight size={16} />
                  </span>
                ) : null}
              </Link>
            );
          })}
        </div>
      </div>

      <div className="mb-6">
        <SectionTitle action={<span className="text-[11px] text-muted">Six products, one platform</span>}>The PulseDesk product family</SectionTitle>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {PRODUCTS.map((product) => {
            const Icon = product.icon;
            return (
              <Card key={product.name} hoverLift className="flex flex-col gap-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl" style={{ backgroundColor: `${product.tint}1f`, color: product.tint }}>
                      <Icon size={18} />
                    </span>
                    <div>
                      <h3 className="text-[14px] font-semibold">{product.name}</h3>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">{product.role}</p>
                    </div>
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-muted">{product.description}</p>
                <Link to={product.to} className="mt-auto inline-flex items-center gap-1 pt-1 text-xs font-medium text-accent hover:underline">
                  {product.cta} <ArrowRight size={12} />
                </Link>
              </Card>
            );
          })}
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <Card tinted className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <Boxes size={16} className="text-accent" />
            <h3 className="text-[14px] font-semibold">Built for MSPs and multi-tenant IT</h3>
          </div>
          <p className="text-xs leading-relaxed text-muted">Manage every client from one console with per-tenant health, security and compliance scores, billing and white-label branding.</p>
          <Link to="/msp" className="mt-auto inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
            Explore MSP Dashboard <ArrowRight size={12} />
          </Link>
        </Card>
        <Card tinted className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <BrainCircuit size={16} className="text-accent" />
            <h3 className="text-[14px] font-semibold">Grounded, explainable AI</h3>
          </div>
          <p className="text-xs leading-relaxed text-muted">Every Copilot answer and AIRE action cites the live facts it used — no invented status, no black-box automation. Human approval stays in the loop.</p>
          <Link to="/copilot" className="mt-auto inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
            See Copilot in action <ArrowRight size={12} />
          </Link>
        </Card>
        <Card tinted className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <BarChart3 size={16} className="text-accent" />
            <h3 className="text-[14px] font-semibold">Prove the value</h3>
          </div>
          <p className="text-xs leading-relaxed text-muted">Managed Readiness Index, cost savings, hours saved and maturity scores give leadership a clear line of sight from operations to outcomes.</p>
          <Link to="/benchmarking" className="mt-auto inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
            Compare against your industry <ArrowRight size={12} />
          </Link>
        </Card>
      </div>
    </div>
  );
}
