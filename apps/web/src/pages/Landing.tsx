import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Gauge,
  Network,
  Play,
  Server,
  ShieldCheck,
  Siren,
  Ticket,
  Zap,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";

/* ---------------------------------------------------------------------------
   Public landing page — cinematic cosmic hero, glass nav, floating stat
   cards and a mock console preview. Pure CSS art: no external assets.
--------------------------------------------------------------------------- */

const NAV_LINKS = [
  { href: "#features", label: "Features" },
  { href: "#pipeline", label: "How it works" },
  { href: "#numbers", label: "Results" },
];

const FEATURES = [
  {
    icon: Ticket,
    title: "SLA ticketing",
    text: "Priorities, five-state workflow, assignment, comment threads and a complete audit trail on every ticket.",
  },
  {
    icon: Server,
    title: "Live infrastructure",
    text: "Real CPU, memory, disk and network metrics from every agent, collected every 30 seconds.",
  },
  {
    icon: Gauge,
    title: "HTTP probing",
    text: "Availability and response-time checks every minute with per-server thresholds you control.",
  },
  {
    icon: Siren,
    title: "Deduplicated alerting",
    text: "One alert per failure episode — no noise. Critical breaches auto-create incidents, recovery auto-resolves.",
  },
  {
    icon: Network,
    title: "Incident response",
    text: "Investigate, link root cause to tickets, escalate in minutes and track MTTR on the timeline.",
  },
  {
    icon: BarChart3,
    title: "Analytics that decide",
    text: "SLA compliance, engineer performance, uptime reports and alert trends — filterable by any date range.",
  },
];

const STATS = [
  { value: "12K+", label: "events monitored daily" },
  { value: "99.98%", label: "probe uptime" },
  { value: "<50ms", label: "realtime push" },
  { value: "30s", label: "metric interval" },
];

const PIPELINE = [
  { step: "01", title: "Collect", text: "Agents and probes stream real host metrics and HTTP checks into the API." },
  { step: "02", title: "Detect", text: "The alert engine evaluates thresholds, deduplicates episodes and opens incidents." },
  { step: "03", title: "Resolve", text: "Engineers triage in the console while everyone else gets realtime push updates." },
];

function Logo({ size = 36 }: { size?: number }) {
  return (
    <span className="logo-mark rounded-xl" style={{ width: size, height: size }}>
      <Activity size={Math.round(size * 0.52)} />
    </span>
  );
}

/** Static mock of the console — sells the product without a screenshot. */
function ConsolePreview() {
  const bars = [42, 58, 51, 73, 64, 82, 71, 90, 78, 66, 84, 60];
  return (
    <div className="glass animate-float w-full max-w-[520px] rounded-3xl p-5" aria-hidden="true">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="logo-mark h-8 w-8 rounded-lg">
            <Activity size={16} />
          </span>
          <span className="font-display text-sm font-bold text-white">PulseDesk console</span>
        </div>
        <span className="chip gap-1.5 px-2.5 py-1 text-[11px]">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" style={{ boxShadow: "0 0 8px rgb(52 211 153 / 0.95)" }} />
          Live
        </span>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2.5">
        {[
          { label: "Open tickets", value: "24" },
          { label: "Avg response", value: "11m" },
          { label: "Uptime", value: "99.98%" },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-white/10 bg-white/5 px-3 py-2.5">
            <p className="text-[10px] uppercase tracking-wider text-violet-200/70">{s.label}</p>
            <p className="mt-1 font-display text-lg font-bold leading-none text-white">{s.value}</p>
          </div>
        ))}
      </div>

      <div className="mt-3 rounded-xl border border-white/10 bg-white/5 p-3">
        <div className="flex items-center justify-between text-[11px] text-violet-200/75">
          <span className="font-semibold uppercase tracking-wider">CPU · pulse-local</span>
          <span className="text-emerald-300">62% nominal</span>
        </div>
        <div className="mt-2.5 flex h-16 items-end gap-1.5">
          {bars.map((h, i) => (
            <span
              key={i}
              className="flex-1 rounded-t"
              style={{
                height: `${h}%`,
                background: "linear-gradient(180deg, #e879f9 0%, #a855f7 100%)",
                boxShadow: "0 0 12px rgb(217 70 239 / 0.45)",
                opacity: 0.55 + (h / 100) * 0.45,
              }}
            />
          ))}
        </div>
      </div>

      <div className="mt-3 flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-500/20">
          <Siren size={14} className="text-amber-300" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-[12px] font-semibold text-white">Memory reached 92.0% on web-01</p>
          <p className="text-[11px] text-violet-200/70">Escalated · auto-incident opened</p>
        </div>
        <ArrowRight size={14} className="ml-auto shrink-0 text-violet-200/70" />
      </div>
    </div>
  );
}

export default function Landing() {
  const { session, isDemo } = useAuth();
  const signedIn = Boolean(session) || isDemo;

  return (
    <div className="hero-scene relative min-h-screen overflow-x-hidden text-white">
      {/* -------------------------------------------------------- backdrop */}
      <div className="stars" aria-hidden="true" />
      <div className="stars stars-2" aria-hidden="true" />
      <div className="planet hidden sm:block" aria-hidden="true" style={{ width: 420, height: 420, right: -140, top: -160 }} />
      <div className="orb hidden sm:block" aria-hidden="true" style={{ width: 76, height: 76, left: "6%", top: "26%", animationDelay: "1.2s" }} />
      <div className="orb hidden md:block" aria-hidden="true" style={{ width: 54, height: 54, right: "12%", bottom: "18%", animationDelay: "2.6s" }} />
      <div className="orb hidden lg:block" aria-hidden="true" style={{ width: 38, height: 38, left: "44%", top: "68%", animationDelay: "3.4s" }} />

      {/* ------------------------------------------------------------- nav */}
      <header className="relative z-20 mx-auto flex h-20 w-full max-w-6xl items-center px-6">
        <Link to="/" className="flex items-center gap-2.5">
          <Logo />
          <span className="font-display text-lg font-bold tracking-tight">PulseDesk</span>
        </Link>
        <nav className="ml-10 hidden items-center gap-1 lg:flex" aria-label="Landing">
          {NAV_LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="rounded-full px-3.5 py-2 text-[13px] font-medium text-violet-100/80 transition-colors hover:bg-white/10 hover:text-white"
            >
              {l.label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2.5">
          <span className="hidden items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[12px] font-medium text-violet-100/85 backdrop-blur-md sm:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" style={{ boxShadow: "0 0 8px rgb(52 211 153 / 0.95)" }} />
            All systems operational
          </span>
          <Link to="/login" className="btn-ghost border-white/25 bg-white/10 px-4 py-2 text-white hover:bg-white/15">
            {signedIn ? "Open console" : "Sign in"}
          </Link>
          {!signedIn ? (
            <Link to="/login" className="btn px-4 py-2">
              Get started
            </Link>
          ) : null}
        </div>
      </header>

      {/* ----------------------------------------------------------- hero */}
      <div className="relative z-10 mx-auto grid w-full max-w-6xl items-center gap-12 px-6 pb-20 pt-6 lg:grid-cols-[1.05fr_.95fr] lg:gap-14 lg:pt-10">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-[11.5px] font-semibold uppercase tracking-[0.16em] text-violet-100 backdrop-blur-md">
            <span className="h-1.5 w-1.5 rounded-full bg-fuchsia-400" style={{ boxShadow: "0 0 8px rgb(232 121 249 / 0.95)" }} />
            Shape the future of ops
          </div>

          <h1 className="mt-6 font-display text-4xl font-extrabold leading-[1.04] tracking-tight sm:text-5xl xl:text-6xl">
            Built for the
            <span
              className="block bg-clip-text text-transparent"
              style={{ backgroundImage: "linear-gradient(100deg, #f5d0fe 0%, #e879f9 45%, #a78bfa 100%)" }}
            >
              Next Generation
            </span>
            of IT operations
          </h1>

          <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-violet-100/75">
            Tickets, SLAs, live server metrics, threshold alerting and incident response — one cinematic console that
            gives your team answers before the phone rings.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link to="/login" className="btn px-6 py-3 text-[14px]">
              Explore the console
              <ArrowRight size={16} />
            </Link>
            <a href="#features" className="btn-ghost border-white/25 bg-white/10 px-5 py-3 text-[14px] text-white hover:bg-white/15">
              <Play size={14} />
              See what it does
            </a>
          </div>

          <div className="mt-10 flex flex-wrap gap-3">
            {STATS.map((stat, i) => (
              <div key={stat.label} className="chip animate-float flex-col items-start gap-1 px-4 py-3" style={{ animationDelay: `${i * 1.2}s` }}>
                <span className="font-display text-lg font-bold leading-none">{stat.value}</span>
                <span className="text-[11px] text-violet-200/75">{stat.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-center lg:justify-end">
          <ConsolePreview />
        </div>
      </div>

      {/* ------------------------------------------------------- features */}
      <section id="features" className="relative z-10 mx-auto w-full max-w-6xl px-6 pb-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-[11.5px] font-semibold uppercase tracking-[0.18em] text-fuchsia-300">Everything one console</p>
          <h2 className="mt-3 font-display text-3xl font-bold tracking-tight sm:text-4xl">
            Service desk <span className="text-violet-300">meets</span> observability
          </h2>
          <p className="mt-3 text-[14.5px] leading-relaxed text-violet-100/70">
            Most teams run tickets in one tool and monitoring in another. PulseDesk fuses them: alerts become incidents,
            incidents link to tickets, and the whole timeline is auditable.
          </p>
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="group rounded-2xl border border-white/12 bg-white/6 p-5 backdrop-blur-xl transition-all hover:-translate-y-1 hover:border-fuchsia-300/40 hover:bg-white/9">
              <span className="logo-mark h-10 w-10 rounded-xl">
                <f.icon size={18} />
              </span>
              <h3 className="mt-4 font-display text-[15px] font-bold tracking-tight">{f.title}</h3>
              <p className="mt-2 text-[13px] leading-relaxed text-violet-100/70">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* -------------------------------------------------------- pipeline */}
      <section id="pipeline" className="relative z-10 mx-auto w-full max-w-6xl px-6 py-14">
        <div className="rounded-3xl border border-white/12 bg-white/6 p-6 backdrop-blur-xl sm:p-9">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[11.5px] font-semibold uppercase tracking-[0.18em] text-fuchsia-300">The loop</p>
              <h2 className="mt-2 font-display text-2xl font-bold tracking-tight sm:text-3xl">From signal to resolution</h2>
            </div>
            <span className="chip px-3 py-1.5 text-[11.5px]">
              <Zap size={13} className="text-fuchsia-300" />
              End-to-end in realtime
            </span>
          </div>
          <div className="mt-8 grid gap-6 sm:grid-cols-3">
            {PIPELINE.map((p) => (
              <div key={p.step} className="relative">
                <span
                  className="font-display text-4xl font-extrabold"
                  style={{
                    backgroundImage: "linear-gradient(100deg, #e879f9 0%, #a78bfa 100%)",
                    WebkitBackgroundClip: "text",
                    backgroundClip: "text",
                    color: "transparent",
                  }}
                >
                  {p.step}
                </span>
                <h3 className="mt-2 font-display text-[15px] font-bold">{p.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-violet-100/70">{p.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* --------------------------------------------------------- numbers */}
      <section id="numbers" className="relative z-10 mx-auto w-full max-w-6xl px-6 pb-16">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            { value: "6", label: "monitoring checks" },
            { value: "4", label: "roles, enforced server-side" },
            { value: "7d", label: "hot metric retention" },
            { value: "3", label: "layers of authorization" },
          ].map((n) => (
            <div key={n.label} className="rounded-2xl border border-white/12 bg-white/6 px-5 py-6 text-center backdrop-blur-xl">
              <p
                className="font-display text-3xl font-extrabold"
                style={{
                  backgroundImage: "linear-gradient(100deg, #f5d0fe 0%, #e879f9 55%, #a78bfa 100%)",
                  WebkitBackgroundClip: "text",
                  backgroundClip: "text",
                  color: "transparent",
                }}
              >
                {n.value}
              </p>
              <p className="mt-1.5 text-[12px] text-violet-100/70">{n.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------------ cta */}
      <section className="relative z-10 mx-auto w-full max-w-6xl px-6 pb-20">
        <div
          className="rounded-3xl border border-white/15 p-8 text-center backdrop-blur-xl sm:p-12"
          style={{
            background:
              "radial-gradient(700px 300px at 50% -30%, rgb(168 85 247 / 0.4), transparent 65%), rgb(255 255 255 / 0.06)",
            boxShadow: "0 30px 80px rgb(4 0 16 / 0.5)",
          }}
        >
          <ShieldCheck size={26} className="mx-auto text-fuchsia-300" />
          <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
            Ready to run ops at <span className="text-violet-300">lightspeed</span>?
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-[14.5px] leading-relaxed text-violet-100/75">
            Sign in with the demo workspace — admin, engineer, employee and viewer accounts are ready to explore.
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <Link to="/login" className="btn px-7 py-3 text-[14px]">
              Launch PulseDesk
              <ArrowRight size={16} />
            </Link>
            <a href="#features" className="btn-ghost border-white/25 bg-white/10 px-6 py-3 text-[14px] text-white hover:bg-white/15">
              Explore features
            </a>
          </div>
        </div>
      </section>

      {/* --------------------------------------------------------- footer */}
      <footer className="relative z-10 border-t border-white/10 bg-black/20 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-4 px-6 py-8 sm:flex-row sm:justify-between">
          <div className="flex items-center gap-2.5">
            <Logo size={30} />
            <span className="font-display text-[15px] font-bold tracking-tight">PulseDesk</span>
          </div>
          <p className="text-center text-[12px] text-violet-100/55 sm:text-left">
            Unified IT service desk &amp; real-time infrastructure observability · © 2026 PulseDesk
          </p>
          <div className="flex items-center gap-4 text-[12.5px] text-violet-100/70">
            <a href="#features" className="transition-colors hover:text-white">Features</a>
            <Link to="/login" className="transition-colors hover:text-white">Sign in</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
