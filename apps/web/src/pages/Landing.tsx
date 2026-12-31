import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  Bot,
  Check,
  ChevronRight,
  Code2,
  Globe2,
  Headphones,
  Mail,
  MessageCircle,
  MonitorSmartphone,
  Network,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Ticket,
  Zap,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";

const CHANNELS = [
  { name: "Email", icon: Mail, color: "text-blue-600", bg: "bg-blue-50" },
  { name: "Client portal", icon: Globe2, color: "text-violet-600", bg: "bg-violet-50" },
  { name: "WhatsApp", icon: MessageCircle, color: "text-emerald-600", bg: "bg-emerald-50" },
  { name: "Live chat", icon: Headphones, color: "text-cyan-600", bg: "bg-cyan-50" },
];

const FEATURE_CARDS = [
  {
    icon: Ticket,
    title: "Unified ticket system",
    text: "Collect, assign and resolve every customer request in one clear queue.",
  },
  {
    icon: Sparkles,
    title: "AI-assisted support",
    text: "Draft contextual replies, triage tickets and help agents respond faster.",
  },
  {
    icon: Zap,
    title: "Workflow automation",
    text: "Route requests, add tasks and notify teammates with flexible rules.",
  },
  {
    icon: ShieldCheck,
    title: "SLA management",
    text: "Set business hours, priorities and escalation rules that keep promises visible.",
  },
  {
    icon: Activity,
    title: "Reports and analytics",
    text: "Measure response time, resolution time, workload and satisfaction.",
  },
  {
    icon: Code2,
    title: "Open API",
    text: "Connect PulseDesk to your CRM, ERP and internal systems.",
  },
];

const TESTIMONIALS = [
  {
    quote:
      "PulseDesk gave our support team one place to manage requests, automate routing and keep customers informed.",
    name: "Amit Jaine",
    role: "Head of Customer Support",
  },
  {
    quote:
      "The knowledge base, client portal and live chat replaced several separate tools and made support much faster.",
    name: "Anand Malik",
    role: "Co-owner",
  },
  {
    quote:
      "We now assign work automatically, see every conversation and report on service quality without extra spreadsheets.",
    name: "Chris Michalak",
    role: "Projects Manager",
  },
];

function Logo() {
  return (
    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#5a5df0] text-white shadow-[0_8px_24px_rgba(90,93,240,.24)]">
      <Activity size={19} strokeWidth={2.4} />
    </span>
  );
}

function TicketPreview() {
  const tickets = [
    { name: "Login issue", person: "JM", status: "In progress", color: "bg-amber-100 text-amber-700" },
    { name: "Invoice for March", person: "AK", status: "Waiting", color: "bg-sky-100 text-sky-700" },
    { name: "Add a new user", person: "RS", status: "Resolved", color: "bg-emerald-100 text-emerald-700" },
  ];

  return (
    <div className="relative mx-auto max-w-[560px] lg:ml-auto">
      <div className="absolute -left-5 top-16 hidden rounded-2xl border border-slate-200 bg-white p-3 shadow-xl sm:block">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
            <Bot size={18} />
          </span>
          <div>
            <p className="text-[11px] font-semibold text-slate-900">AI response ready</p>
            <p className="text-[10px] text-slate-400">Adjusted to your tone</p>
          </div>
        </div>
      </div>

      <div className="rounded-[28px] border border-slate-200 bg-white p-3 shadow-[0_30px_80px_rgba(39,48,85,.16)]">
        <div className="overflow-hidden rounded-[20px] border border-slate-100">
          <div className="flex h-12 items-center border-b border-slate-100 px-4">
            <div className="flex gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-slate-200" />
              <span className="h-2.5 w-2.5 rounded-full bg-slate-200" />
              <span className="h-2.5 w-2.5 rounded-full bg-slate-200" />
            </div>
            <div className="ml-5 h-6 w-32 rounded-md bg-slate-100" />
            <div className="ml-auto h-7 w-7 rounded-full bg-[#5a5df0]" />
          </div>

          <div className="grid grid-cols-[145px_1fr] bg-slate-50/70">
            <aside className="hidden border-r border-slate-100 bg-white p-3 sm:block">
              {["Inbox", "Unassigned", "My tickets", "Resolved"].map((item, index) => (
                <div
                  key={item}
                  className={`mb-1 flex h-9 items-center rounded-lg px-3 text-[11px] ${
                    index === 0 ? "bg-indigo-50 font-semibold text-indigo-700" : "text-slate-500"
                  }`}
                >
                  {item}
                  {index === 0 && <span className="ml-auto rounded-full bg-indigo-100 px-1.5 py-0.5 text-[9px]">24</span>}
                </div>
              ))}
            </aside>

            <div className="min-h-[330px] p-3 sm:p-4">
              <div className="mb-3 flex items-center">
                <div>
                  <p className="text-[12px] font-bold text-slate-900">Customer inbox</p>
                  <p className="text-[10px] text-slate-400">Updated just now</p>
                </div>
                <button type="button" className="ml-auto rounded-lg bg-[#5a5df0] px-3 py-2 text-[10px] font-semibold text-white">
                  New ticket
                </button>
              </div>
              <div className="space-y-2">
                {tickets.map((ticket, index) => (
                  <div key={ticket.name} className="flex items-center rounded-xl border border-slate-100 bg-white p-3 shadow-sm">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-[9px] font-bold text-slate-500">
                      {ticket.person}
                    </span>
                    <div className="ml-3">
                      <p className="text-[11px] font-semibold text-slate-800">{ticket.name}</p>
                      <p className="mt-0.5 text-[9px] text-slate-400">#{1001 + index} · Email</p>
                    </div>
                    <span className={`ml-auto rounded-full px-2 py-1 text-[9px] font-semibold ${ticket.color}`}>
                      {ticket.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Landing() {
  const { session, isDemo } = useAuth();
  const signedIn = Boolean(session) || isDemo;

  return (
    <div className="min-h-screen overflow-x-hidden bg-white text-slate-950">
      <header className="sticky top-0 z-40 border-b border-slate-100/80 bg-white/90 backdrop-blur-xl">
        <div className="mx-auto flex h-[72px] w-full max-w-7xl items-center px-5 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5" aria-label="PulseDesk home">
            <Logo />
            <span className="text-[19px] font-extrabold tracking-[-0.03em]">PulseDesk</span>
          </Link>

          <nav className="ml-12 hidden items-center gap-8 lg:flex" aria-label="Main navigation">
            <a href="#features" className="text-[14px] font-medium text-slate-600 hover:text-slate-950">Features</a>
            <a href="#automation" className="text-[14px] font-medium text-slate-600 hover:text-slate-950">Solutions</a>
            <a href="#pricing" className="text-[14px] font-medium text-slate-600 hover:text-slate-950">Pricing</a>
            <a href="#customers" className="text-[14px] font-medium text-slate-600 hover:text-slate-950">Customers</a>
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <Link
              to="/login"
              className="hidden rounded-xl px-4 py-2.5 text-[14px] font-semibold text-slate-700 hover:bg-slate-50 sm:block"
            >
              {signedIn ? "Open console" : "Sign in"}
            </Link>
            <Link
              to="/login"
              className="rounded-xl bg-[#5a5df0] px-4 py-2.5 text-[13px] font-semibold text-white shadow-[0_8px_20px_rgba(90,93,240,.24)] transition hover:-translate-y-0.5 hover:bg-[#4d50dc]"
            >
              Start 14-day trial
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden">
          <div className="absolute left-1/2 top-[-260px] h-[580px] w-[900px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(99,102,241,.10),transparent_68%)]" />
          <div className="relative mx-auto grid w-full max-w-7xl items-center gap-12 px-5 py-16 lg:grid-cols-[.92fr_1.08fr] lg:px-8 lg:py-24">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-indigo-100 bg-indigo-50 px-3 py-1.5 text-[12px] font-semibold text-indigo-700">
                <Sparkles size={13} />
                AI-powered customer support
              </div>
              <h1 className="mt-6 max-w-[660px] text-[44px] font-extrabold leading-[1.02] tracking-[-0.045em] text-slate-950 sm:text-[58px] lg:text-[66px]">
                Customer support,
                <span className="block text-[#5a5df0]">made remarkably simple.</span>
              </h1>
              <p className="mt-6 max-w-xl text-[17px] leading-8 text-slate-600">
                Bring email, chat, WhatsApp and client requests into one intelligent workspace. Resolve tickets faster
                with automation, AI and a complete view of every customer.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 rounded-xl bg-[#5a5df0] px-5 py-3.5 text-[14px] font-semibold text-white shadow-[0_12px_28px_rgba(90,93,240,.25)]"
                >
                  Start 14-day trial <ArrowRight size={16} />
                </Link>
                <a
                  href="#features"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-5 py-3.5 text-[14px] font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Explore features <ChevronRight size={16} />
                </a>
              </div>
              <p className="mt-4 flex items-center gap-2 text-[12px] text-slate-400">
                <Check size={14} className="text-emerald-500" />
                No credit card required · All features included
              </p>
            </div>
            <TicketPreview />
          </div>
        </section>

        <section className="border-y border-slate-100 bg-slate-50/60">
          <div className="mx-auto grid w-full max-w-7xl grid-cols-2 gap-4 px-5 py-7 md:grid-cols-4 lg:px-8">
            {CHANNELS.map((channel) => (
              <div key={channel.name} className="flex items-center justify-center gap-3 text-slate-600">
                <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${channel.bg} ${channel.color}`}>
                  <channel.icon size={17} />
                </span>
                <span className="text-[13px] font-semibold">{channel.name}</span>
              </div>
            ))}
          </div>
        </section>

        <section id="features" className="mx-auto w-full max-w-7xl px-5 py-20 lg:px-8 lg:py-28">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-[12px] font-bold uppercase tracking-[0.18em] text-[#5a5df0]">One support platform</p>
            <h2 className="mt-4 text-[36px] font-extrabold leading-tight tracking-[-0.035em] text-slate-950 sm:text-[46px]">
              Everything your support team needs
            </h2>
            <p className="mx-auto mt-5 max-w-2xl text-[16px] leading-7 text-slate-600">
              Replace disconnected tools with a flexible helpdesk designed for fast, personal and measurable customer service.
            </p>
          </div>
          <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {FEATURE_CARDS.map((feature) => (
              <div
                key={feature.title}
                className="group rounded-[22px] border border-slate-200 bg-white p-6 transition hover:-translate-y-1 hover:border-indigo-200 hover:shadow-[0_18px_50px_rgba(45,55,95,.09)]"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-[#5a5df0]">
                  <feature.icon size={20} />
                </span>
                <h3 className="mt-5 text-[17px] font-bold text-slate-900">{feature.title}</h3>
                <p className="mt-2 text-[14px] leading-6 text-slate-500">{feature.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="automation" className="bg-[#f7f8ff]">
          <div className="mx-auto grid w-full max-w-7xl items-center gap-12 px-5 py-20 lg:grid-cols-2 lg:px-8 lg:py-28">
            <div>
              <p className="text-[12px] font-bold uppercase tracking-[0.18em] text-[#5a5df0]">Workflow automation</p>
              <h2 className="mt-4 max-w-xl text-[38px] font-extrabold leading-tight tracking-[-0.035em] sm:text-[46px]">
                Automate repetitive work, not customer relationships.
              </h2>
              <p className="mt-5 max-w-xl text-[16px] leading-7 text-slate-600">
                Create rules that route, assign and escalate requests automatically, so every customer gets the right agent at the right time.
              </p>
              <div className="mt-7 space-y-3">
                {[
                  "Assign urgent tickets to the support lead",
                  "Send an acknowledgement after every new request",
                  "Escalate tickets before an SLA breach",
                ].map((rule) => (
                  <div key={rule} className="flex items-center gap-3 text-[14px] font-medium text-slate-700">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                      <Check size={14} />
                    </span>
                    {rule}
                  </div>
                ))}
              </div>
              <Link to="/login" className="mt-8 inline-flex items-center gap-2 text-[14px] font-bold text-[#5a5df0]">
                Explore automation <ArrowRight size={15} />
              </Link>
            </div>

            <div className="rounded-[26px] border border-indigo-100 bg-white p-5 shadow-[0_24px_70px_rgba(64,73,140,.12)]">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div>
                  <p className="text-[12px] font-bold text-slate-900">Urgent ticket routing</p>
                  <p className="mt-1 text-[10px] text-emerald-600">● Workflow active</p>
                </div>
                <span className="rounded-lg bg-indigo-50 px-2.5 py-1.5 text-[10px] font-bold text-indigo-700">When + Then</span>
              </div>
              <div className="mt-5 space-y-3">
                {[
                  ["WHEN", "A ticket is created", "Priority is Critical"],
                  ["THEN", "Assign to", "Senior support"],
                  ["THEN", "Notify", "Support manager"],
                ].map(([tag, label, value], index) => (
                  <div key={label} className="grid grid-cols-[52px_1fr] items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                    <span className="text-[9px] font-bold tracking-wide text-indigo-600">{tag}</span>
                    <div className="flex items-center">
                      <span className="text-[11px] font-semibold text-slate-700">{label}</span>
                      <ChevronRight size={13} className="mx-2 text-slate-300" />
                      <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] text-slate-500">{value}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-7xl px-5 py-20 lg:px-8 lg:py-28">
          <div className="grid gap-5 lg:grid-cols-3">
            <article className="rounded-[24px] border border-slate-200 p-7 lg:col-span-2">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                  <Network size={19} />
                </span>
                <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-violet-600">Knowledge base</p>
              </div>
              <h3 className="mt-6 max-w-lg text-[31px] font-extrabold leading-tight tracking-[-0.03em]">
                Let customers find answers themselves.
              </h3>
              <p className="mt-4 max-w-xl text-[15px] leading-7 text-slate-600">
                Publish clear help articles, organise categories and connect a knowledge base directly to the portal and live chat.
              </p>
              <div className="mt-8 grid gap-3 sm:grid-cols-2">
                {["Getting started", "Account and billing", "Integrations", "Troubleshooting"].map((item) => (
                  <div key={item} className="flex items-center rounded-xl bg-slate-50 px-4 py-3 text-[13px] font-semibold text-slate-700">
                    {item}<ChevronRight size={14} className="ml-auto text-slate-300" />
                  </div>
                ))}
              </div>
            </article>

            <article className="rounded-[24px] bg-slate-950 p-7 text-white">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-cyan-300">
                <Smartphone size={19} />
              </span>
              <p className="mt-5 text-[12px] font-bold uppercase tracking-[0.14em] text-cyan-300">Mobile app</p>
              <h3 className="mt-5 text-[31px] font-extrabold leading-tight tracking-[-0.03em]">
                Support without distance.
              </h3>
              <p className="mt-4 text-[14px] leading-7 text-slate-300">
                Work from the office, road or warehouse. Reply, reassign and update every request from anywhere.
              </p>
              <div className="mt-8 flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-400/15 text-cyan-300">
                  <Smartphone size={18} />
                </span>
                <div>
                  <p className="text-[11px] font-bold">PulseDesk mobile</p>
                  <p className="mt-1 text-[10px] text-slate-400">Available for every agent</p>
                </div>
              </div>
            </article>
          </div>

          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <article className="rounded-[24px] border border-slate-200 p-7">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <Globe2 size={19} />
              </span>
              <h3 className="mt-5 text-[24px] font-extrabold tracking-[-0.03em]">Customer portal</h3>
              <p className="mt-3 text-[14px] leading-7 text-slate-600">
                Give customers a branded place to submit requests, track progress and find answers.
              </p>
            </article>
            <article className="rounded-[24px] border border-slate-200 p-7">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <Code2 size={19} />
              </span>
              <h3 className="mt-5 text-[24px] font-extrabold tracking-[-0.03em]">Open API and integrations</h3>
              <p className="mt-3 text-[14px] leading-7 text-slate-600">
                Connect PulseDesk with the tools your business already uses through APIs and integrations.
              </p>
            </article>
          </div>
        </section>

        <section id="pricing" className="border-y border-slate-100 bg-slate-50/70">
          <div className="mx-auto w-full max-w-7xl px-5 py-20 lg:px-8 lg:py-28">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-[12px] font-bold uppercase tracking-[0.18em] text-[#5a5df0]">Simple pricing</p>
              <h2 className="mt-4 text-[38px] font-extrabold tracking-[-0.035em] sm:text-[46px]">Start small. Grow without limits.</h2>
              <p className="mt-4 text-[15px] leading-7 text-slate-600">All features are included. Choose the plan that matches your team.</p>
            </div>
            <div className="mx-auto mt-12 grid max-w-5xl gap-5 lg:grid-cols-3">
              {[
                { name: "Monthly", price: "$12", period: "/ user / month", action: "Choose monthly" },
                { name: "6 months", price: "$9", period: "/ user / month", action: "Choose 6 months", popular: true },
                { name: "Annual", price: "$8", period: "/ user / month", action: "Choose annual" },
              ].map((plan) => (
                <div
                  key={plan.name}
                  className={`relative rounded-[24px] border p-7 ${
                    plan.popular
                      ? "border-[#5a5df0] bg-white shadow-[0_22px_60px_rgba(90,93,240,.14)]"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  {plan.popular && (
                    <span className="absolute right-5 top-5 rounded-full bg-indigo-50 px-2.5 py-1 text-[10px] font-bold text-indigo-700">
                      Popular
                    </span>
                  )}
                  <p className="text-[13px] font-bold text-slate-500">{plan.name}</p>
                  <div className="mt-5 flex items-end gap-2">
                    <span className="text-[44px] font-extrabold tracking-[-0.05em] text-slate-950">{plan.price}</span>
                    <span className="mb-2 text-[11px] text-slate-400">{plan.period}</span>
                  </div>
                  <ul className="mt-6 space-y-3">
                    {["Unlimited tickets", "Unlimited automations", "SLA and reports", "Knowledge base and portal"].map((item) => (
                      <li key={item} className="flex items-center gap-2 text-[13px] text-slate-600">
                        <Check size={14} className="text-emerald-500" /> {item}
                      </li>
                    ))}
                  </ul>
                  <Link
                    to="/login"
                    className={`mt-7 flex items-center justify-center rounded-xl px-4 py-3 text-[13px] font-bold ${
                      plan.popular ? "bg-[#5a5df0] text-white" : "border border-slate-200 text-slate-700"
                    }`}
                  >
                    {plan.action}
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="customers" className="mx-auto w-full max-w-7xl px-5 py-20 lg:px-8 lg:py-28">
          <div className="text-center">
            <p className="text-[12px] font-bold uppercase tracking-[0.18em] text-[#5a5df0]">Customer stories</p>
            <h2 className="mt-4 text-[38px] font-extrabold tracking-[-0.035em] sm:text-[46px]">Trusted by service teams</h2>
          </div>
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {TESTIMONIALS.map((testimonial) => (
              <article key={testimonial.name} className="rounded-[22px] border border-slate-200 p-6">
                <div className="flex gap-1 text-amber-400" aria-label="5 out of 5 stars">★★★★★</div>
                <p className="mt-5 text-[14px] leading-7 text-slate-600">“{testimonial.quote}”</p>
                <div className="mt-6 flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-50 text-[12px] font-bold text-indigo-700">
                    {testimonial.name.split(" ").map((part) => part[0]).join("")}
                  </span>
                  <div>
                    <p className="text-[12px] font-bold text-slate-900">{testimonial.name}</p>
                    <p className="mt-0.5 text-[10px] text-slate-400">{testimonial.role}</p>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="mx-auto w-full max-w-7xl px-5 pb-16 lg:px-8">
          <div className="relative overflow-hidden rounded-[28px] bg-[#5a5df0] px-6 py-12 text-center text-white sm:px-12">
            <div className="absolute -left-20 -top-24 h-64 w-64 rounded-full border-[40px] border-white/5" />
            <div className="absolute -bottom-28 -right-16 h-64 w-64 rounded-full bg-violet-400/20" />
            <div className="relative">
              <h2 className="text-[36px] font-extrabold tracking-[-0.035em] sm:text-[44px]">Make support feel effortless.</h2>
              <p className="mx-auto mt-4 max-w-xl text-[15px] leading-7 text-indigo-100">
                Try the complete PulseDesk workspace free for 14 days. No credit card required.
              </p>
              <Link
                to="/login"
                className="mt-7 inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3.5 text-[14px] font-bold text-[#5053d9] shadow-lg"
              >
                Start 14-day trial <ArrowRight size={16} />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-100">
        <div className="mx-auto grid w-full max-w-7xl gap-10 px-5 py-12 md:grid-cols-[1.4fr_repeat(3,1fr)] lg:px-8">
          <div>
            <Link to="/" className="flex items-center gap-2.5">
              <Logo />
              <span className="text-[18px] font-extrabold">PulseDesk</span>
            </Link>
            <p className="mt-4 max-w-xs text-[13px] leading-6 text-slate-500">
              A modern helpdesk for connected, fast and measurable customer support.
            </p>
          </div>
          {[
            { title: "Product", links: ["Features", "Pricing", "Integrations", "Mobile app"] },
            { title: "Solutions", links: ["Ticket system", "Live chat", "Knowledge base", "Customer portal"] },
            { title: "Company", links: ["About us", "Customer stories", "Blog", "Contact"] },
          ].map((column) => (
            <div key={column.title}>
              <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-slate-900">{column.title}</p>
              <div className="mt-4 space-y-3">
                {column.links.map((link) => (
                  <a key={link} href={link === "Features" ? "#features" : link === "Pricing" ? "#pricing" : "#"} className="block text-[13px] text-slate-500 hover:text-slate-900">
                    {link}
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="border-t border-slate-100">
          <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-5 py-5 text-[11px] text-slate-400 sm:flex-row sm:items-center sm:justify-between lg:px-8">
            <p>© 2026 PulseDesk. All rights reserved.</p>
            <div className="flex gap-5">
              <a href="#" className="hover:text-slate-700">Privacy policy</a>
              <a href="#" className="hover:text-slate-700">Terms of use</a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
