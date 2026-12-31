// Reference data for the AI-native platform modules (AIDEO / AIRE).
// Shared by the API seed paths and the offline demo backend so both modes
// describe the same catalogue, frameworks and assessment questions.

import type {
  IntegrationDefinition,
  IntegrationCategory,
  MaturityQuestion,
  Playbook,
  PlaybookStep,
} from "../types/platform";

// ---------------------------------------------------------------------------
// Mythos-class defense (Command Center)
// ---------------------------------------------------------------------------

export const DEFENSE_LAYERS = [
  { layer: 1, id: "identity", name: "Identity & Access", description: "MFA enforcement, conditional access and privileged identity protection." },
  { layer: 2, id: "endpoint", name: "Endpoint Shield", description: "EDR posture, device encryption, firewall and attack surface reduction." },
  { layer: 3, id: "network", name: "Network Containment", description: "Micro-segmentation, DNS filtering and automated host isolation." },
  { layer: 4, id: "application", name: "Application Defense", description: "Application allow-listing, patch assurance and runtime protection." },
  { layer: 5, id: "data", name: "Data Protection", description: "Sensitivity labels, DLP policies and encryption key hygiene." },
  { layer: 6, id: "intel", name: "Threat Intelligence", description: "Live indicator feeds, MITRE ATT&CK mapping and hunting rules." },
  { layer: 7, id: "response", name: "Incident Response", description: "ARISE auto-response, forensics capture and analyst runbooks." },
  { layer: 8, id: "reporting", name: "Executive Reporting", description: "Board-ready risk reporting, audit evidence and trend analysis." },
] as const;

// ---------------------------------------------------------------------------
// Attack simulator & stress test scenarios
// ---------------------------------------------------------------------------

export const ATTACK_SIMULATIONS = [
  { id: "ransomware", name: "Ransomware outbreak", description: "Simulated file-encryption behaviour on a finance workstation with lateral movement attempts.", severity: "Critical", mitre: "T1486" },
  { id: "phishing", name: "Credential phishing", description: "Credential-harvesting email link clicked by an employee; impossible-travel sign-in follows.", severity: "High", mitre: "T1566" },
  { id: "lateral", name: "Lateral movement", description: "Pass-the-hash attempts from a compromised endpoint toward the database subnet.", severity: "Critical", mitre: "T1550" },
  { id: "exfil", name: "Data exfiltration", description: "Large outbound transfer to an unknown destination over DNS tunnelling.", severity: "High", mitre: "T1048" },
] as const;

export const STRESS_SIMULATIONS = [
  { id: "cpu-surge", name: "CPU saturation", description: "Simulates a runaway batch job driving the production fleet to 95% CPU for 15 minutes.", intensity: "High" },
  { id: "memory-leak", name: "Memory leak", description: "Simulates a slow memory leak on web servers approaching the paging threshold.", intensity: "Medium" },
  { id: "disk-fill", name: "Disk fill", description: "Simulates log growth filling /var on database hosts within 6 hours.", intensity: "High" },
  { id: "network-latency", name: "Network latency spike", description: "Simulates 400ms added latency between application and database tiers.", intensity: "Medium" },
] as const;

// ---------------------------------------------------------------------------
// Setup guide steps
// ---------------------------------------------------------------------------

export const SETUP_GUIDE_STEPS = [
  { id: "deploy-agent", title: "Deploy monitoring agents", description: "Install the PulseDesk agent on servers so metrics stream with the agent source.", category: "Monitoring", estimated_minutes: 10, link: "/monitoring" },
  { id: "connect-cloud", title: "Connect Microsoft 365 & Google Workspace", description: "Enable delta sync and event webhooks for unified device inventory.", category: "Integrations", estimated_minutes: 15, link: "/cloud-sync" },
  { id: "sync-devices", title: "Sync managed endpoints", description: "Pull Intune and ChromeOS devices into Device Management with health scoring.", category: "Devices", estimated_minutes: 5, link: "/devices" },
  { id: "enable-patching", title: "Configure patch rings", description: "Approve CVSS-prioritised patches and schedule Canary, Pilot and Broad rings.", category: "Patching", estimated_minutes: 10, link: "/patching" },
  { id: "compliance-baseline", title: "Run a compliance baseline", description: "Assess controls for GDPR, NIST, SOC 2, HIPAA and remediate gaps.", category: "Compliance", estimated_minutes: 10, link: "/compliance" },
  { id: "automation", title: "Activate remediation playbooks", description: "Turn on supervised automation and review AIRE approvals.", category: "Automation", estimated_minutes: 10, link: "/aire/playbooks" },
  { id: "copilot", title: "Try PulseDesk Copilot", description: "Ask a natural-language question about your environment and create a ticket.", category: "Copilot", estimated_minutes: 3, link: "/copilot" },
] as const;

// ---------------------------------------------------------------------------
// Compliance frameworks and reference controls
// ---------------------------------------------------------------------------

export interface ComplianceFrameworkMeta {
  id: string;
  name: string;
  full_name: string;
  description: string;
}

export const COMPLIANCE_FRAMEWORKS: ComplianceFrameworkMeta[] = [
  { id: "GDPR", name: "GDPR", full_name: "General Data Protection Regulation", description: "EU data protection requirements for lawful processing, subject rights and breach notification." },
  { id: "HIPAA", name: "HIPAA", full_name: "Health Insurance Portability and Accountability Act", description: "Administrative, physical and technical safeguards for electronic protected health information." },
  { id: "NIST", name: "NIST CSF", full_name: "NIST Cybersecurity Framework 2.0", description: "Identify, protect, detect, respond and recover outcomes for critical infrastructure." },
  { id: "SOC2", name: "SOC 2", full_name: "SOC 2 Type II Trust Services", description: "Security, availability and confidentiality controls audited over time." },
  { id: "ISO27001", name: "ISO 27001", full_name: "ISO/IEC 27001 Information Security Management", description: "Risk-based information security management system requirements." },
  { id: "CIS", name: "CIS Controls", full_name: "CIS Critical Security Controls v8", description: "Prioritised safeguards for cyber defence with implementation groups." },
  { id: "PCI", name: "PCI DSS", full_name: "Payment Card Industry Data Security Standard", description: "Controls protecting cardholder data environments." },
  { id: "CMMC", name: "CMMC", full_name: "Cybersecurity Maturity Model Certification", description: "Defence supply-chain security practices across 14 domains." },
];

export interface ComplianceControlSeed {
  framework: string;
  control_ref: string;
  title: string;
  description: string;
  category: string;
  owner: string;
  demo_status: "Compliant" | "Partial" | "Non-compliant";
}

export const COMPLIANCE_CONTROL_SEEDS: ComplianceControlSeed[] = [
  { framework: "GDPR", control_ref: "Art. 6", title: "Lawful processing & consent records", description: "Document lawful basis for processing personal data and keep consent records auditable.", category: "Data Processing", owner: "Privacy Office", demo_status: "Compliant" },
  { framework: "GDPR", control_ref: "Art. 15", title: "Data subject access request workflow", description: "Fulfil access and erasure requests within statutory timeframes.", category: "Data Subject Rights", owner: "Privacy Office", demo_status: "Partial" },
  { framework: "GDPR", control_ref: "Art. 30", title: "Records of processing activities", description: "Maintain an up-to-date register of processing activities across systems.", category: "Governance", owner: "Compliance", demo_status: "Compliant" },
  { framework: "GDPR", control_ref: "Art. 33", title: "Breach notification within 72 hours", description: "Detect, classify and notify supervisory authorities of personal data breaches.", category: "Incident Response", owner: "Security", demo_status: "Partial" },
  { framework: "HIPAA", control_ref: "164.312(a)", title: "Access control to ePHI", description: "Unique user identification, emergency access and automatic logoff for ePHI systems.", category: "Access Control", owner: "Security", demo_status: "Compliant" },
  { framework: "HIPAA", control_ref: "164.312(b)", title: "Audit logging of ePHI access", description: "Record and review activity in systems that store or transmit ePHI.", category: "Audit", owner: "Compliance", demo_status: "Compliant" },
  { framework: "HIPAA", control_ref: "164.312(a)(2)(iv)", title: "Encryption at rest & in transit", description: "Encrypt ePHI using FIPS-validated cryptography on endpoints, databases and backups.", category: "Encryption", owner: "Security", demo_status: "Partial" },
  { framework: "HIPAA", control_ref: "164.308(a)(5)", title: "Workforce security training", description: "Deliver and track annual security awareness and phishing training.", category: "Training", owner: "HR", demo_status: "Non-compliant" },
  { framework: "NIST", control_ref: "ID.AM", title: "Asset inventory & management", description: "Maintain an accurate inventory of hardware, software and cloud assets.", category: "Identify", owner: "IT Operations", demo_status: "Compliant" },
  { framework: "NIST", control_ref: "PR.AC", title: "Access control & least privilege", description: "Enforce least privilege and review privileged access regularly.", category: "Protect", owner: "Security", demo_status: "Partial" },
  { framework: "NIST", control_ref: "DE.CM", title: "Continuous monitoring & detection", description: "Monitor networks, endpoints and cloud workloads for adverse events.", category: "Detect", owner: "Security", demo_status: "Compliant" },
  { framework: "NIST", control_ref: "RS.RP", title: "Incident response plan", description: "Maintain, test and exercise a documented incident response plan.", category: "Respond", owner: "Security", demo_status: "Partial" },
  { framework: "SOC2", control_ref: "CC6.1", title: "Logical access & MFA enforcement", description: "Require MFA for all administrative and remote access to in-scope systems.", category: "Access", owner: "Security", demo_status: "Compliant" },
  { framework: "SOC2", control_ref: "CC8.1", title: "Change management approvals", description: "All production changes pass through peer review and CAB approval.", category: "Change Management", owner: "IT Operations", demo_status: "Compliant" },
  { framework: "SOC2", control_ref: "CC7.2", title: "Monitoring & alerting coverage", description: "Security events are monitored and alerts are triaged per SLA.", category: "Monitoring", owner: "IT Operations", demo_status: "Compliant" },
  { framework: "SOC2", control_ref: "CC9.2", title: "Vendor risk assessments", description: "Assess and monitor security posture of critical vendors annually.", category: "Vendor Management", owner: "Compliance", demo_status: "Non-compliant" },
  { framework: "ISO27001", control_ref: "A.5.1", title: "Information security policy set", description: "Approve, publish and review security policies at planned intervals.", category: "Governance", owner: "CISO", demo_status: "Compliant" },
  { framework: "ISO27001", control_ref: "Cl. 6.1", title: "Risk assessment & treatment", description: "Identify, score and treat information security risks with owners and deadlines.", category: "Risk Management", owner: "CISO", demo_status: "Partial" },
  { framework: "ISO27001", control_ref: "A.5.19", title: "Supplier security management", description: "Agree and monitor security requirements with suppliers.", category: "Vendor Management", owner: "Procurement", demo_status: "Partial" },
  { framework: "ISO27001", control_ref: "A.8.13", title: "Backup & business continuity", description: "Maintain tested, encrypted backups and documented recovery procedures.", category: "Resilience", owner: "IT Operations", demo_status: "Compliant" },
  { framework: "CIS", control_ref: "CIS 1", title: "Inventory of enterprise assets", description: "Actively manage all enterprise assets with an accurate inventory.", category: "Asset Management", owner: "IT Operations", demo_status: "Compliant" },
  { framework: "CIS", control_ref: "CIS 4", title: "Secure configuration baselines", description: "Establish and enforce hardened configuration baselines for all asset classes.", category: "Configuration", owner: "IT Operations", demo_status: "Partial" },
  { framework: "CIS", control_ref: "CIS 7", title: "Continuous vulnerability management", description: "Scan and remediate vulnerabilities on a risk-based cadence.", category: "Vulnerability Management", owner: "Security", demo_status: "Compliant" },
  { framework: "CIS", control_ref: "CIS 5", title: "Controlled administrative privileges", description: "Inventory, restrict and monitor privileged accounts and admin rights.", category: "Access Control", owner: "Security", demo_status: "Partial" },
  { framework: "PCI", control_ref: "Req. 1", title: "Network segmentation & firewall rules", description: "Isolate cardholder data environments with reviewed firewall and router rules.", category: "Network Security", owner: "Network Team", demo_status: "Compliant" },
  { framework: "PCI", control_ref: "Req. 3", title: "Strong cryptography for stored data", description: "Protect stored account data with strong cryptography and key management.", category: "Data Protection", owner: "Security", demo_status: "Partial" },
  { framework: "PCI", control_ref: "Req. 11", title: "Vulnerability scanning cadence", description: "Run internal and external scans quarterly and after significant changes.", category: "Vulnerability Management", owner: "Security", demo_status: "Compliant" },
  { framework: "PCI", control_ref: "Req. 10", title: "Access logging & monitoring", description: "Log and monitor all access to system components and cardholder data.", category: "Monitoring", owner: "Security", demo_status: "Compliant" },
  { framework: "CMMC", control_ref: "IA.L2-3.5.3", title: "Multi-factor authentication everywhere", description: "Require MFA for local and network access to privileged and non-privileged accounts.", category: "Identity", owner: "Security", demo_status: "Compliant" },
  { framework: "CMMC", control_ref: "IR.L2-3.6.1", title: "Incident response procedures", description: "Establish and test incident handling procedures for covered systems.", category: "Incident Response", owner: "Security", demo_status: "Partial" },
  { framework: "CMMC", control_ref: "SC.L2-3.13.1", title: "System & communications protection", description: "Monitor, control and protect communications at external and internal boundaries.", category: "Network Security", owner: "Network Team", demo_status: "Partial" },
  { framework: "CMMC", control_ref: "AT.L2-3.2.1", title: "Security awareness training", description: "Provide role-based security awareness training to all personnel.", category: "Training", owner: "HR", demo_status: "Non-compliant" },
];

// ---------------------------------------------------------------------------
// Maturity (Gartner-style) assessment
// ---------------------------------------------------------------------------

export const MATURITY_DIMENSIONS = [
  { id: "strategy", name: "Strategy & Governance", description: "How clearly IT strategy, budgets and governance are defined and measured." },
  { id: "service", name: "Service Management", description: "Maturity of ITIL processes: incident, request, change and SLA management." },
  { id: "infrastructure", name: "Infrastructure & Monitoring", description: "Coverage of monitoring, observability and endpoint management." },
  { id: "security", name: "Security & Compliance", description: "Security operations, risk management and regulatory compliance posture." },
  { id: "automation", name: "Automation & AI", description: "Use of automation, runbooks and AI-assisted operations." },
  { id: "experience", name: "Employee Experience", description: "How well digital experience is measured and improved for employees." },
] as const;

const MATURITY_OPTIONS = [
  { label: "Ad hoc / not in place", score: 1 },
  { label: "Basic / partially implemented", score: 2 },
  { label: "Defined & repeatable", score: 3 },
  { label: "Optimised & continuously improved", score: 4 },
];

export const MATURITY_QUESTIONS: MaturityQuestion[] = [
  { id: "q-strategy-1", dimension: "strategy", question: "Is there a documented IT strategy aligned to business outcomes?", options: MATURITY_OPTIONS },
  { id: "q-strategy-2", dimension: "strategy", question: "Are IT budgets and spend tracked per service and tenant?", options: MATURITY_OPTIONS },
  { id: "q-strategy-3", dimension: "strategy", question: "Is there a formal IT steering committee with regular reviews?", options: MATURITY_OPTIONS },
  { id: "q-service-1", dimension: "service", question: "How mature is your incident and major incident process?", options: MATURITY_OPTIONS },
  { id: "q-service-2", dimension: "service", question: "Are SLAs defined per priority and measured automatically?", options: MATURITY_OPTIONS },
  { id: "q-service-3", dimension: "service", question: "Is change management approval enforced for production changes?", options: MATURITY_OPTIONS },
  { id: "q-infrastructure-1", dimension: "infrastructure", question: "What percentage of servers and endpoints is continuously monitored?", options: MATURITY_OPTIONS },
  { id: "q-infrastructure-2", dimension: "infrastructure", question: "Are service dependencies mapped and used for impact analysis?", options: MATURITY_OPTIONS },
  { id: "q-infrastructure-3", dimension: "infrastructure", question: "Is patch compliance tracked across all operating systems?", options: MATURITY_OPTIONS },
  { id: "q-security-1", dimension: "security", question: "Do you run 24/7 threat detection with documented response playbooks?", options: MATURITY_OPTIONS },
  { id: "q-security-2", dimension: "security", question: "Are compliance controls continuously assessed against target frameworks?", options: MATURITY_OPTIONS },
  { id: "q-security-3", dimension: "security", question: "Is risk formally scored, owned and reviewed on a schedule?", options: MATURITY_OPTIONS },
  { id: "q-automation-1", dimension: "automation", question: "How many recurring IT tasks are automated through runbooks or workflows?", options: MATURITY_OPTIONS },
  { id: "q-automation-2", dimension: "automation", question: "Do you use AI or predictive analytics to prevent incidents?", options: MATURITY_OPTIONS },
  { id: "q-automation-3", dimension: "automation", question: "Are automated remediations audited with human approval gates?", options: MATURITY_OPTIONS },
  { id: "q-experience-1", dimension: "experience", question: "Do you measure digital employee experience with a formal score?", options: MATURITY_OPTIONS },
  { id: "q-experience-2", dimension: "experience", question: "Is there a self-service portal and knowledge base for employees?", options: MATURITY_OPTIONS },
  { id: "q-experience-3", dimension: "experience", question: "Do you collect and act on employee satisfaction feedback?", options: MATURITY_OPTIONS },
];

// ---------------------------------------------------------------------------
// Integration marketplace catalogue (60+ tools)
// ---------------------------------------------------------------------------

type AuthType = IntegrationDefinition["auth_type"];

interface CatalogRow {
  id: string;
  name: string;
  category: IntegrationCategory;
  description: string;
  capabilities: string[];
  initials: string;
  color: string;
  popular?: boolean;
  setup?: number;
  auth?: AuthType;
}

const CATALOG_ROWS: CatalogRow[] = [
  // ITSM & Ticketing
  { id: "connectwise-manage", name: "ConnectWise Manage", category: "ITSM & Ticketing", description: "Bi-directional ticket sync with ConnectWise Manage service boards.", capabilities: ["Ticket sync", "Company mapping", "Time entries"], initials: "CW", color: "#E85D2A", popular: true, setup: 10, auth: "api_key" },
  { id: "autotask-psa", name: "Autotask PSA", category: "ITSM & Ticketing", description: "Create and update Autotask tickets automatically from incidents and alerts.", capabilities: ["Ticket sync", "Configuration items", "Billing codes"], initials: "AT", color: "#00A3E0", setup: 10, auth: "api_key" },
  { id: "servicenow", name: "ServiceNow", category: "ITSM & Ticketing", description: "Enterprise ITSM integration for incidents, requests and CMDB sync.", capabilities: ["Incident sync", "CMDB sync", "Change requests"], initials: "SN", color: "#62D84E", popular: true, setup: 15, auth: "oauth" },
  { id: "freshdesk", name: "Freshdesk", category: "ITSM & Ticketing", description: "Keep Freshdesk tickets synchronised with PulseDesk tickets and contacts.", capabilities: ["Ticket sync", "Contact sync", "SLA mirroring"], initials: "FD", color: "#25C16F", setup: 8, auth: "api_key" },
  { id: "jira-service-management", name: "Jira Service Management", category: "ITSM & Ticketing", description: "Mirror PulseDesk incidents and changes into Jira Service Management queues.", capabilities: ["Issue sync", "Status transitions", "Sprint linking"], initials: "JS", color: "#2684FF", popular: true, setup: 10, auth: "oauth" },
  { id: "zendesk", name: "Zendesk", category: "ITSM & Ticketing", description: "Synchronise customer support tickets and organisations with Zendesk.", capabilities: ["Ticket sync", "Org mapping", "Macros"], initials: "ZE", color: "#03363D", setup: 8, auth: "oauth" },
  { id: "freshservice", name: "Freshservice", category: "ITSM & Ticketing", description: "ITSM ticket, asset and change synchronisation with Freshservice.", capabilities: ["Ticket sync", "Asset discovery", "Change sync"], initials: "FS", color: "#25C16F", setup: 10, auth: "api_key" },
  { id: "haloitsm", name: "HaloITSM", category: "ITSM & Ticketing", description: "Two-way ticket and asset sync with HaloITSM service desks.", capabilities: ["Ticket sync", "Asset sync", "Customer sync"], initials: "HA", color: "#5B5BD6", setup: 10, auth: "api_key" },
  // RMM & Monitoring
  { id: "datto-rmm", name: "Datto RMM", category: "RMM & Monitoring", description: "Remote monitoring and management data for managed endpoints.", capabilities: ["Device inventory", "Alert ingest", "Patch status"], initials: "DR", color: "#E85D2A", popular: true, setup: 10, auth: "api_key" },
  { id: "ninjaone", name: "NinjaOne", category: "RMM & Monitoring", description: "Unified IT management: device health, alerts and patching from NinjaOne.", capabilities: ["Device inventory", "Alert ingest", "Patch status"], initials: "N1", color: "#F04B23", setup: 10, auth: "oauth" },
  { id: "datadog", name: "Datadog", category: "RMM & Monitoring", description: "Ingest infrastructure metrics, monitors and events from Datadog.", capabilities: ["Metric ingest", "Event ingest", "Monitor webhooks"], initials: "DD", color: "#632CA6", popular: true, setup: 8, auth: "api_key" },
  { id: "grafana", name: "Grafana", category: "RMM & Monitoring", description: "Embed Grafana dashboards and receive alert webhooks from Grafana.", capabilities: ["Dashboard embeds", "Alert webhooks", "Data source links"], initials: "GR", color: "#F46800", setup: 8, auth: "api_key" },
  { id: "prtg", name: "PRTG Network Monitor", category: "RMM & Monitoring", description: "Network monitoring sensors and alerts pushed from PRTG.", capabilities: ["Sensor ingest", "Alert webhooks", "Uptime sync"], initials: "PR", color: "#00A0DF", setup: 8, auth: "api_key" },
  { id: "zabbix", name: "Zabbix", category: "RMM & Monitoring", description: "Enterprise monitoring integration for hosts, triggers and problems.", capabilities: ["Host sync", "Problem ingest", "Trigger mapping"], initials: "ZB", color: "#D40000", setup: 10, auth: "api_key" },
  { id: "connectwise-automate", name: "ConnectWise Automate", category: "RMM & Monitoring", description: "Endpoint monitoring, patching and automation data from ConnectWise Automate.", capabilities: ["Device inventory", "Patch status", "Script results"], initials: "CA", color: "#E85D2A", setup: 12, auth: "api_key" },
  { id: "atera", name: "Atera", category: "RMM & Monitoring", description: "RMM alerts and device inventory from Atera for MSP tenants.", capabilities: ["Device inventory", "Alert ingest", "Ticket sync"], initials: "AE", color: "#0B7BEA", setup: 10, auth: "api_key" },
  { id: "prometheus", name: "Prometheus", category: "RMM & Monitoring", description: "Scrape Prometheus Alertmanager webhooks and remote-write metrics.", capabilities: ["Alert webhooks", "Metric ingest", "Rule mapping"], initials: "PM", color: "#E6522C", setup: 10, auth: "webhook" },
  { id: "new-relic", name: "New Relic", category: "RMM & Monitoring", description: "Application performance and infrastructure data from New Relic.", capabilities: ["Metric ingest", "Alert ingest", "Entity mapping"], initials: "NR", color: "#1CE783", setup: 8, auth: "api_key" },
  { id: "dynatrace", name: "Dynatrace", category: "RMM & Monitoring", description: "Observability and automatic problem detection from Dynatrace.", capabilities: ["Problem ingest", "Metric ingest", "Topology sync"], initials: "DY", color: "#1496FF", setup: 10, auth: "api_key" },
  { id: "elastic", name: "Elastic Observability", category: "RMM & Monitoring", description: "Logs, metrics and uptime data from the Elastic Stack.", capabilities: ["Log ingest", "Metric ingest", "Alert ingest"], initials: "EL", color: "#FEC514", setup: 12, auth: "api_key" },
  // Microsoft Ecosystem
  { id: "microsoft-365", name: "Microsoft 365", category: "Microsoft Ecosystem", description: "Full Microsoft 365 admin integration: users, licences, mailboxes and service health.", capabilities: ["User sync", "Licence usage", "Service health"], initials: "M3", color: "#D83B01", popular: true, setup: 12, auth: "oauth" },
  { id: "entra-id", name: "Entra ID (Azure AD)", category: "Microsoft Ecosystem", description: "Identity and access management: users, groups, roles and sign-in risk.", capabilities: ["User sync", "Group sync", "Risk signals"], initials: "EI", color: "#0078D4", popular: true, setup: 10, auth: "oauth" },
  { id: "microsoft-intune", name: "Microsoft Intune", category: "Microsoft Ecosystem", description: "Endpoint management: device compliance, configuration and health.", capabilities: ["Device sync", "Compliance state", "Configuration profiles"], initials: "IN", color: "#0078D4", popular: true, setup: 10, auth: "oauth" },
  { id: "microsoft-defender", name: "Microsoft Defender", category: "Microsoft Ecosystem", description: "Security alerts and incidents from Microsoft Defender for Endpoint and 365.", capabilities: ["Alert ingest", "Incident sync", "Device isolation"], initials: "DF", color: "#0078D4", setup: 10, auth: "oauth" },
  { id: "microsoft-teams", name: "Microsoft Teams", category: "Microsoft Ecosystem", description: "Send alert and incident notifications to Teams channels with an interactive bot.", capabilities: ["Channel alerts", "Incident collaboration", "Bot commands"], initials: "MT", color: "#6264A7", popular: true, setup: 5, auth: "webhook" },
  { id: "power-bi", name: "Power BI", category: "Microsoft Ecosystem", description: "Publish PulseDesk datasets and embed Power BI reports in analytics views.", capabilities: ["Dataset export", "Report embeds", "Scheduled refresh"], initials: "PB", color: "#F2C811", setup: 12, auth: "oauth" },
  { id: "azure", name: "Microsoft Azure", category: "Microsoft Ecosystem", description: "Full Azure resource management: VMs, cost, alerts and resource health.", capabilities: ["Resource inventory", "Cost ingest", "Alert ingest"], initials: "AZ", color: "#0078D4", setup: 12, auth: "oauth" },
  // Cloud Platforms
  { id: "aws", name: "Amazon Web Services", category: "Cloud Platforms", description: "EC2, S3, IAM and CloudWatch inventory, cost and alert ingestion.", capabilities: ["Resource inventory", "Cost ingest", "CloudWatch alerts"], initials: "AW", color: "#FF9900", popular: true, setup: 15, auth: "api_key" },
  { id: "google-cloud", name: "Google Cloud", category: "Cloud Platforms", description: "GCP resource monitoring, billing export and alert ingestion.", capabilities: ["Resource inventory", "Cost ingest", "Alert ingest"], initials: "GC", color: "#4285F4", setup: 12, auth: "oauth" },
  { id: "cloudflare", name: "Cloudflare", category: "Cloud Platforms", description: "DNS and CDN management, WAF events and zone analytics.", capabilities: ["DNS records", "WAF events", "Zone analytics"], initials: "CF", color: "#F38020", setup: 6, auth: "api_key" },
  { id: "digitalocean", name: "DigitalOcean", category: "Cloud Platforms", description: "Droplet and database monitoring with cost tracking.", capabilities: ["Droplet inventory", "Cost ingest", "Alert ingest"], initials: "DO", color: "#0080FF", setup: 8, auth: "api_key" },
  { id: "linode", name: "Akamai Linode", category: "Cloud Platforms", description: "Cloud instance monitoring and billing data from Linode.", capabilities: ["Instance inventory", "Cost ingest", "Alert ingest"], initials: "LI", color: "#00A95C", setup: 8, auth: "api_key" },
  { id: "kubernetes", name: "Kubernetes", category: "Cloud Platforms", description: "Cluster, node and workload health via the Kubernetes API.", capabilities: ["Cluster inventory", "Workload health", "Event ingest"], initials: "K8", color: "#326CE5", setup: 15, auth: "api_key" },
  // Security & Compliance
  { id: "crowdstrike", name: "CrowdStrike Falcon", category: "Security & Compliance", description: "EDR detections, device posture and containment actions from Falcon.", capabilities: ["Detection ingest", "Device isolation", "Vulnerability data"], initials: "CS", color: "#FC0000", setup: 12, auth: "oauth" },
  { id: "sentinelone", name: "SentinelOne", category: "Security & Compliance", description: "AI-powered endpoint protection: threats, agents and mitigation actions.", capabilities: ["Threat ingest", "Agent inventory", "Containment"], initials: "S1", color: "#6E3AFF", setup: 12, auth: "api_key" },
  { id: "qualys", name: "Qualys", category: "Security & Compliance", description: "Vulnerability management scan results and asset posture.", capabilities: ["Vulnerability ingest", "Asset posture", "Report export"], initials: "QU", color: "#ED2E26", setup: 12, auth: "api_key" },
  { id: "tenable", name: "Tenable", category: "Security & Compliance", description: "Exposure management and vulnerability findings from Tenable.", capabilities: ["Vulnerability ingest", "Asset mapping", "Report export"], initials: "TE", color: "#00A3A1", setup: 12, auth: "api_key" },
  { id: "splunk", name: "Splunk", category: "Security & Compliance", description: "SIEM integration: forward PulseDesk audit and security events to Splunk.", capabilities: ["Event forwarding", "Search macros", "Alert correlation"], initials: "SP", color: "#65A637", setup: 15, auth: "api_key" },
  { id: "rapid7", name: "Rapid7", category: "Security & Compliance", description: "Security analytics and vulnerability data from Rapid7 Insight.", capabilities: ["Vulnerability ingest", "Alert ingest", "Asset mapping"], initials: "R7", color: "#E0002B", setup: 12, auth: "api_key" },
  { id: "wazuh", name: "Wazuh", category: "Security & Compliance", description: "Open-source SIEM and XDR alerts ingested through the Wazuh API.", capabilities: ["Alert ingest", "Agent inventory", "Compliance checks"], initials: "WZ", color: "#005C9C", setup: 12, auth: "api_key" },
  { id: "veeam", name: "Veeam Backup", category: "Security & Compliance", description: "Backup job status, restore points and immutability posture.", capabilities: ["Job status", "Restore points", "Compliance checks"], initials: "VE", color: "#00B336", setup: 10, auth: "api_key" },
  // Communication
  { id: "slack", name: "Slack", category: "Communication", description: "Alert notifications, incident channels and approvals through a Slack bot.", capabilities: ["Channel alerts", "Incident channels", "Approval actions"], initials: "SL", color: "#611F69", popular: true, setup: 5, auth: "oauth" },
  { id: "pagerduty", name: "PagerDuty", category: "Communication", description: "Incident escalation and on-call routing through PagerDuty services.", capabilities: ["Incident escalation", "On-call schedules", "Event routing"], initials: "PD", color: "#06AC38", setup: 6, auth: "api_key" },
  { id: "twilio", name: "Twilio", category: "Communication", description: "SMS and voice alerts for critical incidents and escalations.", capabilities: ["SMS alerts", "Voice calls", "Delivery status"], initials: "TW", color: "#F22F46", setup: 8, auth: "api_key" },
  { id: "discord", name: "Discord", category: "Communication", description: "Community and team notifications through Discord webhooks.", capabilities: ["Channel alerts", "Bot commands"], initials: "DI", color: "#5865F2", setup: 3, auth: "webhook" },
  { id: "email-smtp", name: "Email (SMTP)", category: "Communication", description: "Custom email alerts and ticket notifications via your SMTP provider.", capabilities: ["Email alerts", "Ticket notifications", "Templates"], initials: "EM", color: "#0EA5E9", setup: 8, auth: "smtp" },
  { id: "zoom", name: "Zoom", category: "Communication", description: "Create incident bridge meetings automatically for major incidents.", capabilities: ["Bridge meetings", "Recording links"], initials: "ZO", color: "#2D8CFF", setup: 6, auth: "oauth" },
  // Identity & Access
  { id: "okta", name: "Okta", category: "Identity & Access", description: "Identity lifecycle, sign-in risk and application assignment data from Okta.", capabilities: ["User sync", "Risk signals", "App assignments"], initials: "OK", color: "#007DC1", setup: 10, auth: "oauth" },
  { id: "jumpcloud", name: "JumpCloud", category: "Identity & Access", description: "Directory users, systems and policy results from JumpCloud.", capabilities: ["User sync", "System inventory", "Policy results"], initials: "JC", color: "#00A65A", setup: 10, auth: "api_key" },
  { id: "duo", name: "Duo Security", category: "Identity & Access", description: "MFA enrollment and authentication telemetry from Duo.", capabilities: ["MFA telemetry", "User sync", "Policy status"], initials: "DU", color: "#6BBF4E", setup: 8, auth: "api_key" },
  { id: "jamf", name: "Jamf Pro", category: "Identity & Access", description: "Apple MDM inventory, compliance and patch status for Macs and iOS devices.", capabilities: ["Device sync", "Compliance state", "Patch status"], initials: "JA", color: "#0070C0", setup: 12, auth: "api_key" },
  { id: "kandji", name: "Kandji", category: "Identity & Access", description: "Apple device management blueprints, compliance and threat alerts.", capabilities: ["Device sync", "Compliance state", "Threat alerts"], initials: "KA", color: "#6E56CF", setup: 10, auth: "api_key" },
  // Productivity
  { id: "google-workspace", name: "Google Workspace", category: "Productivity", description: "Users, ChromeOS devices and audit logs from Google Workspace.", capabilities: ["User sync", "ChromeOS devices", "Audit logs"], initials: "GW", color: "#34A853", popular: true, setup: 12, auth: "oauth" },
  { id: "chromeos", name: "ChromeOS Devices", category: "Productivity", description: "ChromeOS device fleet health, compliance and auto-update status.", capabilities: ["Device sync", "Update status", "Compliance state"], initials: "CR", color: "#1A73E8", setup: 8, auth: "oauth" },
  { id: "github", name: "GitHub", category: "Productivity", description: "Deployment tracking, repository activity and webhook-driven change events.", capabilities: ["Deployment events", "PR linking", "Webhook alerts"], initials: "GH", color: "#24292F", setup: 6, auth: "oauth" },
  { id: "gitlab", name: "GitLab", category: "Productivity", description: "Pipeline status, deployments and merge request events from GitLab.", capabilities: ["Pipeline status", "Deployment events", "Webhook ingest"], initials: "GL", color: "#FC6D26", setup: 6, auth: "oauth" },
  { id: "confluence", name: "Confluence", category: "Productivity", description: "Publish knowledge base articles and incident postmortems to Confluence.", capabilities: ["Article export", "Postmortem publish", "Space mapping"], initials: "CO", color: "#172B4D", setup: 6, auth: "oauth" },
  // Developer Tools
  { id: "jenkins", name: "Jenkins", category: "Developer Tools", description: "Build and deployment notifications from Jenkins pipelines.", capabilities: ["Build events", "Deployment tracking", "Webhook ingest"], initials: "JE", color: "#D33833", setup: 6, auth: "api_key" },
  { id: "terraform-cloud", name: "Terraform Cloud", category: "Developer Tools", description: "Infrastructure-as-code run notifications and drift detection.", capabilities: ["Run events", "Drift alerts", "Workspace inventory"], initials: "TF", color: "#7B42BC", setup: 8, auth: "api_key" },
  { id: "ansible", name: "Ansible Automation", category: "Developer Tools", description: "Trigger approved automation job templates from remediation playbooks.", capabilities: ["Job templates", "Inventory sync", "Job status"], initials: "AN", color: "#EE0000", setup: 10, auth: "api_key" },
  { id: "docker", name: "Docker", category: "Developer Tools", description: "Container host inventory, image vulnerabilities and health checks.", capabilities: ["Container inventory", "Image scanning", "Health checks"], initials: "DK", color: "#2496ED", setup: 8, auth: "api_key" },
  { id: "webhooks", name: "Custom Webhooks", category: "Developer Tools", description: "Build custom integrations with outbound webhooks, REST API and OAuth 2.0.", capabilities: ["Outbound webhooks", "REST API", "OAuth 2.0"], initials: "WH", color: "#64748B", setup: 5, auth: "webhook" },
];

export const INTEGRATION_CATALOG: IntegrationDefinition[] = CATALOG_ROWS.map((row) => ({
  id: row.id,
  name: row.name,
  category: row.category,
  description: row.description,
  capabilities: row.capabilities,
  initials: row.initials,
  color: row.color,
  popular: Boolean(row.popular),
  setup_minutes: row.setup ?? 8,
  auth_type: row.auth ?? "api_key",
}));

export const INTEGRATION_CATEGORIES: IntegrationCategory[] = [
  "ITSM & Ticketing",
  "RMM & Monitoring",
  "Microsoft Ecosystem",
  "Cloud Platforms",
  "Security & Compliance",
  "Communication",
  "Identity & Access",
  "Productivity",
  "Developer Tools",
];

// ---------------------------------------------------------------------------
// Playbook templates (seeded into playbooks table)
// ---------------------------------------------------------------------------

const step = (
  id: string,
  name: string,
  action: string,
  description: string,
  type: PlaybookStep["type"],
  timeout = 60,
  rollback?: string,
): PlaybookStep => ({
  id,
  name,
  action,
  description,
  type,
  timeout_seconds: timeout,
  continue_on_error: false,
  ...(rollback ? { rollback_action: rollback } : {}),
});

export const PLAYBOOK_TEMPLATES: Array<Omit<Playbook, "id" | "created_at" | "updated_at">> = [
  {
    name: "High CPU remediation",
    description: "Diagnose sustained CPU saturation, restart the approved worker service and verify recovery.",
    category: "Performance",
    trigger: "CPU_THRESHOLD alert confirmed on a production server",
    is_active: true,
    requires_approval: true,
    auto_execute: false,
    execution_count: 34,
    success_rate: 94,
    avg_duration_seconds: 48,
    tags: ["cpu", "performance", "self-heal"],
    steps: [
      step("s1", "Collect diagnostics", "gather_metrics", "Capture CPU, load average and top processes from the last 15 minutes.", "check", 30),
      step("s2", "Check service health", "check_service_health", "Confirm the application service is responsive before restarting.", "check", 30),
      step("s3", "Restart approved worker", "restart_service", "Restart the allow-listed worker service with a graceful stop.", "remediation", 90, "restore_service_state"),
      step("s4", "Verify recovery", "verify_metrics", "Confirm CPU returns below threshold for 5 consecutive minutes.", "check", 300),
      step("s5", "Notify stakeholders", "notify_channel", "Post the outcome to the operations channel and close the linked alert.", "notification", 15),
    ],
  },
  {
    name: "Disk space recovery",
    description: "Free space safely on a host approaching its disk threshold by rotating logs and clearing approved caches.",
    category: "Capacity",
    trigger: "DISK_THRESHOLD alert with less than 10% free space",
    is_active: true,
    requires_approval: true,
    auto_execute: false,
    execution_count: 21,
    success_rate: 100,
    avg_duration_seconds: 72,
    tags: ["disk", "capacity", "cleanup"],
    steps: [
      step("s1", "Audit volume usage", "check_disk_space", "List largest directories and growth over the last 24 hours.", "check", 30),
      step("s2", "Rotate logs", "rotate_logs", "Compress and truncate log files beyond the retention limit.", "remediation", 120, "restore_log_archive"),
      step("s3", "Clear approved cache", "clear_cache", "Clear only allow-listed cache directories.", "remediation", 60),
      step("s4", "Verify free space", "verify_metrics", "Confirm free space is above the recovery target.", "check", 60),
    ],
  },
  {
    name: "Compromised endpoint isolation",
    description: "ARISE auto-response: isolate a device, revoke sessions, rotate credentials and preserve forensic evidence.",
    category: "Security",
    trigger: "Critical security event with high-confidence malware or lateral movement detection",
    is_active: true,
    requires_approval: false,
    auto_execute: true,
    execution_count: 12,
    success_rate: 100,
    avg_duration_seconds: 9,
    tags: ["security", "zero-trust", "auto-response", "ARISE"],
    steps: [
      step("s1", "Quarantine device", "isolate_device", "Remove the endpoint from the network while keeping management connectivity.", "remediation", 15, "release_device"),
      step("s2", "Revoke active sessions", "rotate_credentials", "Invalidate refresh tokens and reset the compromised account password.", "remediation", 30),
      step("s3", "Collect forensics", "collect_forensics", "Capture memory, event logs, registry snapshot and network connections.", "check", 120),
      step("s4", "Notify responders", "notify_channel", "Page the on-call security engineer with the incident report.", "notification", 15),
    ],
  },
  {
    name: "Password reset & account unlock",
    description: "Tier-1 automation for the most common service desk requests: verify identity, reset credentials and confirm access.",
    category: "Service Desk",
    trigger: "Ticket categorised as Access & Permissions with 'password' or 'unlock' in the subject",
    is_active: true,
    requires_approval: false,
    auto_execute: true,
    execution_count: 142,
    success_rate: 98,
    avg_duration_seconds: 22,
    tags: ["tier1", "identity", "ticket-automation"],
    steps: [
      step("s1", "Verify requester", "verify_identity", "Confirm the requester identity against the directory profile.", "check", 30),
      step("s2", "Reset credentials", "reset_password", "Issue a one-time password and require change at next sign-in.", "remediation", 60),
      step("s3", "Unlock account", "unlock_account", "Clear lockout state and reset failed sign-in counters.", "remediation", 30),
      step("s4", "Confirm with requester", "notify_requester", "Send confirmation and close the ticket if resolved.", "notification", 15),
    ],
  },
  {
    name: "Patch rollback on failure",
    description: "Automatically roll back a failed patch deployment to the previous stable state and open an incident.",
    category: "Patching",
    trigger: "Patch deployment failure rate above 5% in a ring",
    is_active: true,
    requires_approval: true,
    auto_execute: false,
    execution_count: 7,
    success_rate: 100,
    avg_duration_seconds: 180,
    tags: ["patching", "rollback"],
    steps: [
      step("s1", "Identify failed devices", "list_failed_endpoints", "Collect devices reporting failure and error codes.", "check", 60),
      step("s2", "Roll back patch", "rollback_patch", "Restore the previous stable patch state on affected devices.", "remediation", 300, "redeploy_patch"),
      step("s3", "Verify rollback", "verify_metrics", "Confirm devices check in healthy on the prior version.", "check", 120),
      step("s4", "Open incident", "create_incident", "Create an incident with the failure report attached.", "notification", 30),
    ],
  },
  {
    name: "VPN connectivity triage",
    description: "Diagnose VPN slowness or disconnects for a user or tenant by checking gateway health, tunnels and client versions.",
    category: "Network",
    trigger: "Ticket or Copilot report mentioning VPN connectivity",
    is_active: true,
    requires_approval: false,
    auto_execute: false,
    execution_count: 58,
    success_rate: 91,
    avg_duration_seconds: 55,
    tags: ["vpn", "network", "triage"],
    steps: [
      step("s1", "Check VPN gateway health", "check_service_health", "Query gateway availability, latency and active tunnel count.", "check", 30),
      step("s2", "Inspect recent VPN alerts", "gather_metrics", "Pull related alerts and latency metrics for the last 24 hours.", "check", 30),
      step("s3", "Compare client versions", "verify_metrics", "Find devices on outdated VPN clients and flag them.", "check", 45),
      step("s4", "Apply client profile", "push_configuration", "Push the approved VPN profile to affected devices.", "remediation", 120, "restore_configuration"),
    ],
  },
];

// ---------------------------------------------------------------------------
// Copilot metadata
// ---------------------------------------------------------------------------

export const COPILOT_CAPABILITIES = [
  "Natural language diagnostics across servers, alerts, tickets and devices",
  "Conversational ticketing — ask the Copilot to create a ticket for you",
  "Workflow orchestration suggestions using approved remediation playbooks",
  "Security incident triage and response recommendations",
  "Read-only script generation (PowerShell, Bash, KQL) — never auto-executed",
];

export const COPILOT_EXAMPLE_PROMPTS = [
  "What is the health of my environment right now?",
  "Why is db-01 slow?",
  "Which devices are at risk of failing?",
  "Show me critical security events",
  "What is our compliance score?",
  "Create a ticket for VPN slowness reported by finance",
  "Which patches are pending?",
  "Generate a PowerShell script to check disk space",
];
