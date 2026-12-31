// Deterministic seed data for the AI-native platform modules. Used as the
// offline demo dataset and as the first-run baseline for a fresh workspace.
import type {
  AireEvent,
  CloudSyncConnection,
  CloudSyncRun,
  ComplianceControl,
  CostFinding,
  Device,
  DeviceComplianceState,
  DeviceSource,
  DeviceStatus,
  DeviceType,
  GovernancePolicy,
  IntegrationConnection,
  PatchDeployment,
  PatchItem,
  Playbook,
  PlaybookExecution,
  Prediction,
  RiskItem,
  SecurityEvent,
  Tenant,
  TenantInvoice,
  ThreatIndicator,
  Vulnerability,
} from "../types/platform";
import {
  COMPLIANCE_CONTROL_SEEDS,
  INTEGRATION_CATALOG,
  PLAYBOOK_TEMPLATES,
} from "../constants/platform";
import type { PlatformState } from "./model";
import { DAY_MS, HOUR_MS, MINUTE_MS, clamp, round, seeded, sum } from "./utils";

interface DeviceRow {
  name: string;
  hostname: string;
  os: string;
  os_version: string;
  device_type: DeviceType;
  owner: string;
  dept: string;
  health: number;
  risk: number;
  status: DeviceStatus;
  patch: number;
  source: DeviceSource;
  compliance?: DeviceComplianceState;
  cpu?: number;
  mem?: number;
  disk?: number;
  predicted?: number;
  encrypted?: boolean;
  firewall?: boolean;
  antivirus?: boolean;
  checkInAgo?: number;
}

const TENANT_SEEDS: Array<Omit<Tenant, "endpoints" | "users" | "open_tickets" | "open_alerts" | "created_at">> = [
  { id: "ten-1", name: "Contoso Manufacturing", slug: "contoso", industry: "Manufacturing", plan: "Enterprise", health_score: 91, security_score: 88, compliance_score: 93, patch_compliance: 94, mrr: 8450, status: "Active", primary_contact: "Dana Whitfield", primary_email: "dana@contoso.example", region: "US-East", renewal_date: "" },
  { id: "ten-2", name: "Northwind Retail", slug: "northwind", industry: "Retail", plan: "Professional", health_score: 82, security_score: 79, compliance_score: 74, patch_compliance: 81, mrr: 4200, status: "Active", primary_contact: "Marcus Lee", primary_email: "marcus@northwind.example", region: "US-West", renewal_date: "" },
  { id: "ten-3", name: "Acme Health", slug: "acme-health", industry: "Healthcare", plan: "Enterprise", health_score: 86, security_score: 90, compliance_score: 88, patch_compliance: 89, mrr: 7800, status: "Active", primary_contact: "Dr. Elena Ruiz", primary_email: "elena@acmehealth.example", region: "EU-West", renewal_date: "" },
  { id: "ten-4", name: "Globex Financial", slug: "globex", industry: "Financial Services", plan: "Enterprise", health_score: 88, security_score: 92, compliance_score: 95, patch_compliance: 91, mrr: 9600, status: "Active", primary_contact: "Priya Nair", primary_email: "priya@globex.example", region: "APAC", renewal_date: "" },
  { id: "ten-5", name: "Initech Software", slug: "initech", industry: "Technology", plan: "Professional", health_score: 76, security_score: 71, compliance_score: 68, patch_compliance: 73, mrr: 3900, status: "Active", primary_contact: "Tom Brennan", primary_email: "tom@initech.example", region: "US-East", renewal_date: "" },
  { id: "ten-6", name: "Stark Logistics", slug: "stark-logistics", industry: "Transportation", plan: "Starter", health_score: 69, security_score: 64, compliance_score: 58, patch_compliance: 67, mrr: 1900, status: "Trial", primary_contact: "Ava Thompson", primary_email: "ava@starklogistics.example", region: "US-Central", renewal_date: "" },
  { id: "ten-7", name: "Wayne Enterprises", slug: "wayne", industry: "Conglomerate", plan: "Professional", health_score: 84, security_score: 86, compliance_score: 82, patch_compliance: 85, mrr: 4650, status: "Active", primary_contact: "Lucius Fox", primary_email: "lucius@wayne.example", region: "US-East", renewal_date: "" },
  { id: "ten-8", name: "Umbrella Labs", slug: "umbrella-labs", industry: "Biotechnology", plan: "Starter", health_score: 63, security_score: 55, compliance_score: 52, patch_compliance: 60, mrr: 2100, status: "Suspended", primary_contact: "Albert Wesker", primary_email: "albert@umbrella.example", region: "EU-Central", renewal_date: "" },
];

export function createSeedState(nowMs: number = Date.now()): PlatformState {
  const iso = (msAgo: number) => new Date(nowMs - msAgo).toISOString();
  const future = (ms: number) => new Date(nowMs + ms).toISOString();
  const inDays = (days: number) => new Date(nowMs + days * DAY_MS).toISOString();

  // ------------------------------------------------------------------ tenants
  const tenants: Tenant[] = TENANT_SEEDS.map((t, i) => ({
    ...t,
    endpoints: [420, 180, 310, 265, 140, 65, 205, 88][i],
    users: [510, 220, 380, 300, 160, 70, 240, 95][i],
    open_tickets: [3, 7, 4, 2, 11, 9, 5, 14][i],
    open_alerts: [1, 4, 2, 0, 6, 5, 2, 9][i],
    renewal_date: inDays([45, 78, 21, 120, 15, 9, 64, -12][i]),
    created_at: iso((420 - i * 31) * DAY_MS),
  }));

  // ------------------------------------------------------------------ devices
  const deviceRows: DeviceRow[] = [
    { name: "LAPTOP-FIN-014", hostname: "laptop-fin-014", os: "Windows", os_version: "11 23H2", device_type: "Laptop", owner: "Priya Sharma", dept: "Finance", health: 92, risk: 18, status: "Online", patch: 96, source: "intune", cpu: 22, mem: 54, disk: 61 },
    { name: "WS-FIN-022", hostname: "ws-fin-022", os: "Windows", os_version: "11 23H2", device_type: "Desktop", owner: "Daniel Okafor", dept: "Finance", health: 41, risk: 86, status: "At risk", patch: 38, source: "intune", compliance: "Non-compliant", cpu: 74, mem: 88, disk: 91, predicted: 82, antivirus: false, firewall: false, checkInAgo: 20 * MINUTE_MS },
    { name: "LAPTOP-ENG-007", hostname: "laptop-eng-007", os: "macOS", os_version: "Sonoma 14.6", device_type: "Laptop", owner: "Rohan Mehta", dept: "Engineering", health: 88, risk: 22, status: "Online", patch: 91, source: "intune", cpu: 31, mem: 62, disk: 55 },
    { name: "LAPTOP-ENG-011", hostname: "laptop-eng-011", os: "macOS", os_version: "Ventura 13.6", device_type: "Laptop", owner: "Sofia Alvarez", dept: "Engineering", health: 67, risk: 58, status: "Online", patch: 64, source: "agent", compliance: "Non-compliant", cpu: 48, mem: 71, disk: 79, predicted: 57, firewall: false },
    { name: "SRV-APP-01", hostname: "srv-app-01", os: "Linux", os_version: "Ubuntu 22.04 LTS", device_type: "Server", owner: "IT Operations", dept: "Infrastructure", health: 90, risk: 20, status: "Online", patch: 94, source: "agent", cpu: 41, mem: 66, disk: 58, predicted: 24 },
    { name: "SRV-DB-01", hostname: "srv-db-01", os: "Linux", os_version: "Ubuntu 22.04 LTS", device_type: "Server", owner: "IT Operations", dept: "Infrastructure", health: 64, risk: 72, status: "At risk", patch: 71, source: "agent", cpu: 79, mem: 86, disk: 92, predicted: 77, checkInAgo: 6 * MINUTE_MS },
    { name: "SRV-MAIL-01", hostname: "srv-mail-01", os: "Windows Server", os_version: "2022", device_type: "Server", owner: "IT Operations", dept: "Infrastructure", health: 81, risk: 34, status: "Online", patch: 86, source: "agent", cpu: 35, mem: 58, disk: 64, predicted: 36 },
    { name: "WS-HR-003", hostname: "ws-hr-003", os: "Windows", os_version: "11 22H2", device_type: "Desktop", owner: "Emma Lindqvist", dept: "HR", health: 72, risk: 44, status: "Online", patch: 69, source: "intune", compliance: "Non-compliant", cpu: 18, mem: 47, disk: 72, predicted: 41, encrypted: false },
    { name: "CB-SALES-032", hostname: "cb-sales-032", os: "ChromeOS", os_version: "126.0", device_type: "Laptop", owner: "James Carter", dept: "Sales", health: 86, risk: 24, status: "Online", patch: 98, source: "intune", cpu: 24, mem: 51, disk: 40 },
    { name: "CB-SALES-045", hostname: "cb-sales-045", os: "ChromeOS", os_version: "124.0", device_type: "Laptop", owner: "Nina Petrova", dept: "Sales", health: 70, risk: 49, status: "Offline", patch: 77, source: "intune", cpu: 0, mem: 0, disk: 38, checkInAgo: 3 * DAY_MS + 4 * HOUR_MS },
    { name: "IPHONE-OPS-09", hostname: "iphone-ops-09", os: "iOS", os_version: "17.5", device_type: "Mobile", owner: "Liam O'Connor", dept: "Operations", health: 79, risk: 35, status: "Online", patch: 88, source: "intune", compliance: "Unknown", cpu: 12, mem: 44, disk: 66 },
    { name: "VM-BUILD-07", hostname: "vm-build-07", os: "Linux", os_version: "Debian 12", device_type: "VM", owner: "Platform Team", dept: "Engineering", health: 84, risk: 29, status: "Online", patch: 89, source: "agent", cpu: 52, mem: 69, disk: 49, predicted: 31 },
    { name: "WS-LEGAL-006", hostname: "ws-legal-006", os: "Windows", os_version: "10 22H2", device_type: "Desktop", owner: "Grace Kim", dept: "Legal", health: 55, risk: 66, status: "Isolated", patch: 44, source: "intune", compliance: "Non-compliant", cpu: 66, mem: 78, disk: 84, predicted: 63, checkInAgo: 45 * MINUTE_MS },
    { name: "LAPTOP-MKT-019", hostname: "laptop-mkt-019", os: "macOS", os_version: "Sonoma 14.6", device_type: "Laptop", owner: "Oliver Smith", dept: "Marketing", health: 90, risk: 16, status: "Online", patch: 95, source: "intune", cpu: 27, mem: 56, disk: 52 },
    { name: "SRV-WEB-02", hostname: "srv-web-02", os: "Linux", os_version: "Ubuntu 24.04 LTS", device_type: "Server", owner: "IT Operations", dept: "Infrastructure", health: 87, risk: 25, status: "Online", patch: 92, source: "agent", cpu: 38, mem: 61, disk: 47, predicted: 28 },
    { name: "WS-SUPPORT-004", hostname: "ws-support-004", os: "Windows", os_version: "11 23H2", device_type: "Desktop", owner: "Hannah Weiss", dept: "Customer Support", health: 62, risk: 61, status: "At risk", patch: 53, source: "agent", compliance: "Non-compliant", cpu: 59, mem: 81, disk: 88, predicted: 69, antivirus: false, checkInAgo: 2 * HOUR_MS },
  ];

  const devices: Device[] = deviceRows.map((row, i) => {
    const tenant = tenants[i % tenants.length];
    const compliance: DeviceComplianceState = row.compliance ?? "Compliant";
    const cpu = row.cpu ?? 0;
    const mem = row.mem ?? 0;
    return {
      id: `dev-${i + 1}`,
      name: row.name,
      hostname: row.hostname,
      os: row.os,
      os_version: row.os_version,
      device_type: row.device_type,
      owner_name: row.owner,
      owner_email: `${row.owner.toLowerCase().replace(/[^a-z]+/g, ".").replace(/^\.|\.$/g, "")}@pulsedesk.example`,
      department: row.dept,
      tenant_id: tenant.id,
      tenant_name: tenant.name,
      compliance_state: compliance,
      management_state: row.source === "intune" || row.source === "agent" ? "Managed" : "Unmanaged",
      health_score: row.health,
      risk_score: row.risk,
      cpu_percent: cpu,
      memory_percent: mem,
      disk_percent: row.disk ?? 0,
      encryption_enabled: row.encrypted ?? (row.os !== "Windows" || i % 3 !== 0),
      firewall_enabled: row.firewall ?? true,
      antivirus_enabled: row.antivirus ?? true,
      patch_compliance_percent: row.patch,
      last_check_in: iso(row.checkInAgo ?? (2 + (i % 9)) * MINUTE_MS),
      last_sync_at: iso((i % 5) * 10 * MINUTE_MS + 4 * MINUTE_MS),
      predicted_failure_risk: row.predicted ?? Math.max(8, Math.round(row.risk * 0.45)),
      source: row.source,
      status: row.status,
      created_at: iso((200 + i * 9) * DAY_MS),
      updated_at: iso((i % 7) * HOUR_MS + 10 * MINUTE_MS),
    };
  });

  // ------------------------------------------------------------ security events
  const securityEvents: SecurityEvent[] = [
    {
      id: "sec-1",
      title: "Ransomware encryption behaviour on WS-LEGAL-006",
      description: "Endpoint sensor blocked a process mass-renaming documents with .locked extensions and attempting shadow copy deletion.",
      severity: "Critical",
      status: "Contained",
      category: "Malware",
      device_id: "dev-13",
      device_name: "WS-LEGAL-006",
      user_email: "grace.kim@pulsedesk.example",
      source_ip: "10.42.18.77",
      mitre_technique: "T1486",
      detected_at: iso(38 * MINUTE_MS),
      resolved_at: null,
      confidence: 97,
      response_time_seconds: 14,
      actions_taken: [
        { action: "isolate_device", at: iso(36 * MINUTE_MS), by: "ARISE Auto-Response", detail: "Device removed from network, management channel retained." },
        { action: "rotate_credentials", at: iso(35 * MINUTE_MS), by: "ARISE Auto-Response", detail: "Sessions revoked and password reset." },
        { action: "collect_forensics", at: iso(33 * MINUTE_MS), by: "ARISE Auto-Response", detail: "Memory and event logs captured." },
      ],
      created_at: iso(38 * MINUTE_MS),
      updated_at: iso(33 * MINUTE_MS),
    },
    {
      id: "sec-2",
      title: "Impossible travel sign-in followed by MFA fatigue",
      description: "Successful sign-in from Lagos, Nigeria 12 minutes after a session from London; 14 MFA push prompts were denied by the user.",
      severity: "High",
      status: "Investigating",
      category: "Phishing",
      device_id: null,
      user_email: "oliver.smith@pulsedesk.example",
      source_ip: "185.220.101.44",
      mitre_technique: "T1566",
      detected_at: iso(2 * HOUR_MS),
      resolved_at: null,
      confidence: 88,
      response_time_seconds: 95,
      actions_taken: [{ action: "investigate", at: iso(110 * MINUTE_MS), by: "Nadia Farouk", detail: "Case opened and mailbox rules reviewed." }],
      created_at: iso(2 * HOUR_MS),
      updated_at: iso(110 * MINUTE_MS),
    },
    {
      id: "sec-3",
      title: "Suspicious PowerShell encoded command on WS-SUPPORT-004",
      description: "Base64-encoded PowerShell command spawned from Outlook attempting to download a second-stage payload.",
      severity: "High",
      status: "New",
      category: "Privilege Escalation",
      device_id: "dev-16",
      device_name: "WS-SUPPORT-004",
      user_email: "hannah.weiss@pulsedesk.example",
      source_ip: "10.42.22.19",
      mitre_technique: "T1059.001",
      detected_at: iso(22 * MINUTE_MS),
      resolved_at: null,
      confidence: 91,
      response_time_seconds: null,
      actions_taken: [],
      created_at: iso(22 * MINUTE_MS),
      updated_at: iso(22 * MINUTE_MS),
    },
    {
      id: "sec-4",
      title: "Brute-force authentication attempts against VPN gateway",
      description: "312 failed sign-ins across 41 accounts from a single ASN within 10 minutes.",
      severity: "Medium",
      status: "Resolved",
      category: "Brute Force",
      device_id: null,
      user_email: null,
      source_ip: "45.155.205.233",
      mitre_technique: "T1110",
      detected_at: iso(7 * HOUR_MS),
      resolved_at: iso(6 * HOUR_MS),
      confidence: 99,
      response_time_seconds: 42,
      actions_taken: [
        { action: "block_ip", at: iso(6 * HOUR_MS + 50 * MINUTE_MS), by: "Rohan Mehta", detail: "Source IP blocked at the edge firewall for 24 hours." },
        { action: "resolve", at: iso(6 * HOUR_MS), by: "Rohan Mehta", detail: "No successful authentication observed." },
      ],
      created_at: iso(7 * HOUR_MS),
      updated_at: iso(6 * HOUR_MS),
    },
    {
      id: "sec-5",
      title: "Unusual outbound DNS volume from SRV-DB-01",
      description: "DNS tunnelling pattern detected: 18k TXT queries to a newly registered domain over 15 minutes.",
      severity: "High",
      status: "Investigating",
      category: "Data Exfiltration",
      device_id: "dev-6",
      device_name: "SRV-DB-01",
      user_email: null,
      source_ip: "10.42.9.11",
      mitre_technique: "T1048",
      detected_at: iso(55 * MINUTE_MS),
      resolved_at: null,
      confidence: 84,
      response_time_seconds: 120,
      actions_taken: [{ action: "investigate", at: iso(48 * MINUTE_MS), by: "Rohan Mehta", detail: "Packet capture started on database VLAN." }],
      created_at: iso(55 * MINUTE_MS),
      updated_at: iso(48 * MINUTE_MS),
    },
    {
      id: "sec-6",
      title: "Pass-the-hash lateral movement attempt",
      description: "NTLM authentication from WS-FIN-022 toward database subnet using a service account hash.",
      severity: "Critical",
      status: "New",
      category: "Lateral Movement",
      device_id: "dev-2",
      device_name: "WS-FIN-022",
      user_email: "daniel.okafor@pulsedesk.example",
      source_ip: "10.42.14.31",
      mitre_technique: "T1550",
      detected_at: iso(9 * MINUTE_MS),
      resolved_at: null,
      confidence: 93,
      response_time_seconds: null,
      actions_taken: [],
      created_at: iso(9 * MINUTE_MS),
      updated_at: iso(9 * MINUTE_MS),
    },
    {
      id: "sec-7",
      title: "Confidential data shared with external tenant",
      description: "A file labelled Confidential — M&A was shared with an external gmail.com address by a finance user.",
      severity: "Medium",
      status: "New",
      category: "Policy Violation",
      device_id: "dev-1",
      device_name: "LAPTOP-FIN-014",
      user_email: "priya.sharma@pulsedesk.example",
      source_ip: "10.42.14.20",
      mitre_technique: "T1530",
      detected_at: iso(3 * HOUR_MS),
      resolved_at: null,
      confidence: 78,
      response_time_seconds: null,
      actions_taken: [],
      created_at: iso(3 * HOUR_MS),
      updated_at: iso(3 * HOUR_MS),
    },
    {
      id: "sec-8",
      title: "Anomalous privileged role assignment",
      description: "A new Global Administrator was added outside the change window by a non-admin account.",
      severity: "High",
      status: "Resolved",
      category: "Anomaly",
      device_id: null,
      user_email: "tom.brennan@pulsedesk.example",
      source_ip: "20.190.151.7",
      mitre_technique: "T1098",
      detected_at: iso(26 * HOUR_MS),
      resolved_at: iso(25 * HOUR_MS),
      confidence: 90,
      response_time_seconds: 300,
      actions_taken: [
        { action: "rotate_credentials", at: iso(25 * HOUR_MS + 5 * MINUTE_MS), by: "Nadia Farouk", detail: "Sessions revoked and role removed." },
        { action: "resolve", at: iso(25 * HOUR_MS), by: "Nadia Farouk", detail: "False elevation reverted; user re-trained." },
      ],
      created_at: iso(26 * HOUR_MS),
      updated_at: iso(25 * HOUR_MS),
    },
    {
      id: "sec-9",
      title: "Outdated browser exploit attempt blocked",
      description: "Exploit kit landing page blocked by web filtering; endpoint attempted drive-by download.",
      severity: "Medium",
      status: "False Positive",
      category: "Malware",
      device_id: "dev-4",
      device_name: "LAPTOP-ENG-011",
      user_email: "sofia.alvarez@pulsedesk.example",
      source_ip: "10.42.10.54",
      mitre_technique: "T1189",
      detected_at: iso(30 * HOUR_MS),
      resolved_at: iso(29 * HOUR_MS),
      confidence: 62,
      response_time_seconds: 180,
      actions_taken: [{ action: "false_positive", at: iso(29 * HOUR_MS), by: "Rohan Mehta", detail: "Download blocked; no execution occurred." }],
      created_at: iso(30 * HOUR_MS),
      updated_at: iso(29 * HOUR_MS),
    },
  ];

  const indicators: ThreatIndicator[] = [
    { id: "ioc-1", indicator: "185.220.101.44", type: "ip", threat_type: "Credential stuffing", severity: "High", confidence: 92, last_seen: iso(40 * MINUTE_MS), source: "PulseDesk Threat Intel" },
    { id: "ioc-2", indicator: "cdn-update-sync.top", type: "domain", threat_type: "Malware C2", severity: "Critical", confidence: 96, last_seen: iso(2 * HOUR_MS), source: "AlienVault OTX" },
    { id: "ioc-3", indicator: "45.155.205.233", type: "ip", threat_type: "Brute force", severity: "Medium", confidence: 88, last_seen: iso(6 * HOUR_MS), source: "PulseDesk Threat Intel" },
    { id: "ioc-4", indicator: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", type: "hash", threat_type: "Ransomware payload", severity: "Critical", confidence: 94, last_seen: iso(1 * HOUR_MS), source: "AbuseCH Malware Bazaar" },
    { id: "ioc-5", indicator: "login-microsoftonline-verify.com", type: "domain", threat_type: "Phishing", severity: "High", confidence: 90, last_seen: iso(3 * HOUR_MS), source: "PhishTank" },
    { id: "ioc-6", indicator: "http://198.51.100.23/payload/stage2.bin", type: "url", threat_type: "Second-stage payload", severity: "High", confidence: 87, last_seen: iso(25 * MINUTE_MS), source: "PulseDesk Sandbox" },
    { id: "ioc-7", indicator: "91.219.236.19", type: "ip", threat_type: "Scanning", severity: "Low", confidence: 71, last_seen: iso(11 * HOUR_MS), source: "PulseDesk Threat Intel" },
    { id: "ioc-8", indicator: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678", type: "hash", threat_type: "Infostealer", severity: "High", confidence: 85, last_seen: iso(5 * HOUR_MS), source: "AbuseCH Malware Bazaar" },
  ];

  const vulnerabilities: Vulnerability[] = [
    { id: "vuln-1", cve_id: "CVE-2026-21412", title: "Windows Pragmatic General Multicast RCE", description: "Remote code execution in the Windows message queueing service reachable over the network.", severity: "Critical", cvss: 9.8, affected_assets: 6, status: "Open", published_at: iso(9 * DAY_MS) },
    { id: "vuln-2", cve_id: "CVE-2026-18822", title: "OpenSSL buffer over-read in TLS handshake", description: "A crafted certificate chain can crash services or leak memory contents.", severity: "High", cvss: 8.1, affected_assets: 4, status: "Open", published_at: iso(14 * DAY_MS) },
    { id: "vuln-3", cve_id: "CVE-2026-10931", title: "Chrome V8 type confusion", description: "Type confusion in V8 allows remote code execution via a crafted HTML page.", severity: "High", cvss: 8.8, affected_assets: 11, status: "Patched", published_at: iso(21 * DAY_MS) },
    { id: "vuln-4", cve_id: "CVE-2026-07705", title: "Fortinet SSL-VPN path traversal", description: "Unauthenticated path traversal enabling administrative access.", severity: "Critical", cvss: 9.6, affected_assets: 2, status: "Mitigated", published_at: iso(30 * DAY_MS) },
    { id: "vuln-5", cve_id: "CVE-2025-44321", title: "PostgreSQL privilege escalation", description: "Authenticated user can gain superuser privileges through crafted SQL functions.", severity: "High", cvss: 7.5, affected_assets: 3, status: "Open", published_at: iso(35 * DAY_MS) },
    { id: "vuln-6", cve_id: "CVE-2025-39918", title: "macOS kernel information disclosure", description: "An application may read kernel memory via a race condition.", severity: "Medium", cvss: 5.5, affected_assets: 5, status: "Open", published_at: iso(40 * DAY_MS) },
    { id: "vuln-7", cve_id: "CVE-2025-36207", title: "Linux netfilter out-of-bounds write", description: "Local privilege escalation in nftables.", severity: "High", cvss: 7.8, affected_assets: 4, status: "Open", published_at: iso(45 * DAY_MS) },
    { id: "vuln-8", cve_id: "CVE-2025-30014", title: "Excel memory corruption", description: "Opening a malicious spreadsheet can lead to code execution.", severity: "Medium", cvss: 6.1, affected_assets: 8, status: "Patched", published_at: iso(52 * DAY_MS) },
  ];

  // ----------------------------------------------------------------- controls
  const controls: ComplianceControl[] = COMPLIANCE_CONTROL_SEEDS.map((seed, i) => {
    const status = seed.demo_status;
    const compliant = status === "Compliant";
    return {
      id: `ctl-${i + 1}`,
      framework: seed.framework,
      control_ref: seed.control_ref,
      title: seed.title,
      description: seed.description,
      category: seed.category,
      status,
      owner: seed.owner,
      evidence: compliant ? "Continuous monitoring evidence collected automatically." : null,
      remediation_plan: compliant ? null : status === "Partial" ? "Complete the remaining implementation steps and attach evidence." : "Assign an owner and implement the control within 30 days.",
      last_checked_at: compliant ? iso((i % 6) * HOUR_MS + 20 * MINUTE_MS) : null,
      updated_at: iso((i % 14) * DAY_MS + 3 * HOUR_MS),
    };
  });

  // -------------------------------------------------------------------- risks
  const riskSeeds: Array<[string, string, RiskItem["category"], number, number, RiskItem["status"], string, string]> = [
    ["Ransomware disruption of legal files", "An isolated endpoint attempted file encryption; backups and restore drills need validation.", "Security", 4, 5, "Mitigating", "CISO", "Validate immutable backups, segment backups and complete tabletop exercise."],
    ["Unpatched internet-facing services", "Six assets remain exposed to CVE-2026-21412 with a public exploit available.", "Operational", 5, 5, "Open", "IT Operations", "Emergency patch ring for exposed hosts and temporary virtual patching at the edge."],
    ["Third-party vendor without security assessment", "Two vendors with access to personal data have no completed security assessment.", "Vendor", 3, 4, "Open", "Procurement", "Send security questionnaires and require SOC 2 reports before contract renewal."],
    ["GDPR data subject request backlogs", "Median DSAR turnaround is 34 days against a 30-day statutory deadline.", "Compliance", 3, 4, "Mitigating", "Privacy Office", "Automate identity verification and introduce a 20-day internal SLA."],
    ["Cloud cost overrun above budget", "Unused E5 licences and idle test VMs are driving spend 14% above plan.", "Financial", 4, 3, "Mitigating", "Finance", "Reclaim inactive licences and schedule non-production shutdowns."],
    ["Single point of failure in database tier", "SRV-DB-01 runs without a warm standby and is approaching disk saturation.", "Operational", 3, 5, "Open", "IT Operations", "Provision standby replica and expand storage with alerting at 80%."],
    ["Loss of key security personnel", "Two of four security engineers hold unique operational knowledge.", "Strategic", 2, 4, "Accepted", "CISO", "Document runbooks and cross-train two additional engineers."],
    ["HIPAA training non-compliance", "17% of clinical staff have not completed annual privacy training.", "Compliance", 3, 3, "Mitigating", "HR", "Automated reminders with manager escalation and monthly completion reporting."],
  ];
  const risks: RiskItem[] = riskSeeds.map(([title, description, category, likelihood, impact, status, owner, plan], i) => {
    const score = likelihood * impact;
    return {
      id: `risk-${i + 1}`,
      title,
      description,
      category,
      likelihood,
      impact,
      score,
      level: score >= 20 ? "Critical" : score >= 12 ? "High" : score >= 6 ? "Medium" : "Low",
      status,
      owner,
      mitigation_plan: plan,
      due_date: inDays([12, 4, 25, 18, 40, 7, 90, 21][i]),
      created_at: iso((60 - i * 5) * DAY_MS),
      updated_at: iso((i + 1) * DAY_MS),
    };
  });

  const policies: GovernancePolicy[] = [
    { id: "pol-1", name: "Acceptable Use Policy", category: "Security", description: "Rules for acceptable use of company systems, data and AI assistants.", status: "Enforced", compliance_rate: 96, owner: "CISO", last_reviewed_at: iso(20 * DAY_MS), updated_at: iso(20 * DAY_MS) },
    { id: "pol-2", name: "Access Control & Least Privilege", category: "Identity", description: "Role-based access, quarterly access reviews and privileged access management.", status: "Enforced", compliance_rate: 91, owner: "Security", last_reviewed_at: iso(45 * DAY_MS), updated_at: iso(45 * DAY_MS) },
    { id: "pol-3", name: "Data Retention & Privacy", category: "Privacy", description: "Retention schedules for customer, employee and telemetry data.", status: "Review", compliance_rate: 83, owner: "Privacy Office", last_reviewed_at: iso(190 * DAY_MS), updated_at: iso(190 * DAY_MS) },
    { id: "pol-4", name: "Patch & Vulnerability Management", category: "Operations", description: "Patch SLAs by severity and remediation cadence for all asset classes.", status: "Enforced", compliance_rate: 89, owner: "IT Operations", last_reviewed_at: iso(32 * DAY_MS), updated_at: iso(32 * DAY_MS) },
    { id: "pol-5", name: "AI Usage & Automation Guardrails", category: "AI Governance", description: "Human approval gates and audit requirements for autonomous remediation.", status: "Draft", compliance_rate: 64, owner: "CISO", last_reviewed_at: null, updated_at: iso(6 * DAY_MS) },
    { id: "pol-6", name: "Incident Response Plan", category: "Security", description: "Roles, escalation paths and communication templates for security incidents.", status: "Review", compliance_rate: 87, owner: "Security", last_reviewed_at: iso(120 * DAY_MS), updated_at: iso(120 * DAY_MS) },
  ];

  // ------------------------------------------------------------------ patches
  const patchRows: Array<[string, string, PatchItem["os"], string | null, string | null, number, PatchItem["status"], number, number, boolean, number, number]> = [
    ["2026-12 Cumulative Update for Windows 11 23H2", "Microsoft", "Windows", "KB5062144", "CVE-2026-21412", 9.8, "Approved", 9, 4, true, 412, 2],
    ["OpenSSL security update 3.0.15", "OpenSSL", "Linux", null, "CVE-2026-18822", 8.1, "Pending", 6, 0, false, 18, 1],
    ["Google Chrome 131.0.6778.86", "Google", "Application", null, "CVE-2026-10931", 8.8, "Deployed", 13, 11, false, 96, 3],
    ["FortiOS SSL-VPN 7.4.4 hotfix", "Fortinet", "Application", null, "CVE-2026-07705", 9.6, "Deployed", 2, 2, false, 54, 5],
    ["PostgreSQL 16.4 minor release", "PostgreSQL", "Linux", null, "CVE-2025-44321", 7.5, "Approved", 4, 1, true, 78, 2],
    ["macOS Sonoma 14.6.1 security update", "Apple", "macOS", null, "CVE-2025-39918", 5.5, "Pending", 5, 0, true, 2140, 1],
    ["Linux kernel 6.8.9 security release", "Canonical", "Linux", null, "CVE-2025-36207", 7.8, "Pending", 6, 0, true, 165, 1],
    ["Microsoft 365 Apps December update", "Microsoft", "Application", "KB5071210", "CVE-2025-30014", 6.1, "Deployed", 12, 8, false, 186, 4],
    ["7-Zip 24.09", "Igor Pavlov", "Application", null, "CVE-2026-20117", 7.2, "Failed", 11, 1, false, 2, 1],
    ["Zoom Workplace 6.2.7", "Zoom", "Application", null, null, 4.3, "Deployed", 12, 12, false, 84, 6],
  ];
  const patches: PatchItem[] = patchRows.map(([title, vendor, os, kb, cve, cvss, status, affected, patched, reboot, size, releasedDaysAgo], i) => ({
    id: `pat-${i + 1}`,
    title,
    vendor,
    os,
    kb_id: kb,
    cve_id: cve,
    cvss,
    severity: cvss >= 9 ? "Critical" : cvss >= 7 ? "High" : cvss >= 4 ? "Medium" : "Low",
    release_date: iso(releasedDaysAgo * DAY_MS),
    size_mb: size,
    requires_reboot: reboot,
    status,
    affected_devices: affected,
    patched_devices: patched,
    created_at: iso(releasedDaysAgo * DAY_MS + 2 * HOUR_MS),
  }));

  const deployments: PatchDeployment[] = [
    { id: "dep-1", name: "December security baseline — Canary ring", patch_ids: ["pat-1", "pat-3"], patch_titles: ["2026-12 Cumulative Update for Windows 11 23H2", "Google Chrome 131.0.6778.86"], ring: "Canary", status: "Completed", scheduled_at: iso(2 * DAY_MS), started_at: iso(2 * DAY_MS - 4 * MINUTE_MS), completed_at: iso(2 * DAY_MS - 26 * MINUTE_MS), success_count: 3, failure_count: 0, total_devices: 3, rollback_on_failure: true, created_by: "Demo Admin", created_at: iso(3 * DAY_MS) },
    { id: "dep-2", name: "December security baseline — Pilot ring", patch_ids: ["pat-1"], patch_titles: ["2026-12 Cumulative Update for Windows 11 23H2"], ring: "Pilot", status: "In progress", scheduled_at: iso(2 * HOUR_MS), started_at: iso(90 * MINUTE_MS), completed_at: null, success_count: 2, failure_count: 0, total_devices: 5, rollback_on_failure: true, created_by: "Demo Admin", created_at: iso(DAY_MS) },
    { id: "dep-3", name: "Browser & runtime updates — Broad ring", patch_ids: ["pat-3", "pat-10"], patch_titles: ["Google Chrome 131.0.6778.86", "Zoom Workplace 6.2.7"], ring: "Broad", status: "Scheduled", scheduled_at: future(6 * HOUR_MS), started_at: null, completed_at: null, success_count: 0, failure_count: 0, total_devices: 12, rollback_on_failure: true, created_by: "Demo Admin", created_at: iso(4 * HOUR_MS) },
    { id: "dep-4", name: "7-Zip emergency rollout — Pilot", patch_ids: ["pat-9"], patch_titles: ["7-Zip 24.09"], ring: "Pilot", status: "Rolled back", scheduled_at: iso(4 * DAY_MS), started_at: iso(4 * DAY_MS - 3 * MINUTE_MS), completed_at: iso(4 * DAY_MS - 40 * MINUTE_MS), success_count: 1, failure_count: 2, total_devices: 3, rollback_on_failure: true, created_by: "Demo Admin", created_at: iso(5 * DAY_MS) },
  ];

  // ----------------------------------------------------------------- playbooks
  const playbooks: Playbook[] = PLAYBOOK_TEMPLATES.map((template, i) => ({
    ...template,
    id: `pb-${i + 1}`,
    created_at: iso((120 - i * 12) * DAY_MS),
    updated_at: iso((10 - i) * DAY_MS + 2 * HOUR_MS),
  }));

  const executions: PlaybookExecution[] = [
    {
      id: "exec-1", playbook_id: "pb-3", playbook_name: "Compromised endpoint isolation", triggered_by: "ARISE Auto-Response", target: "WS-LEGAL-006", incident_id: null,
      status: "completed", current_step: 4, total_steps: 4,
      logs: [
        { step: "Quarantine device", status: "ok", at: iso(36 * MINUTE_MS), detail: "Device removed from network; management channel retained." },
        { step: "Revoke active sessions", status: "ok", at: iso(36 * MINUTE_MS - 3000), detail: "4 refresh tokens revoked, password reset." },
        { step: "Collect forensics", status: "ok", at: iso(34 * MINUTE_MS), detail: "2.1 GB forensic package uploaded to evidence vault." },
        { step: "Notify responders", status: "ok", at: iso(33 * MINUTE_MS), detail: "On-call security engineer paged on Teams and SMS." },
      ],
      started_at: iso(36 * MINUTE_MS), completed_at: iso(33 * MINUTE_MS), duration_seconds: 9, created_at: iso(36 * MINUTE_MS),
    },
    {
      id: "exec-2", playbook_id: "pb-1", playbook_name: "High CPU remediation", triggered_by: "Rohan Mehta", target: "srv-app-01", incident_id: "inc-1",
      status: "completed", current_step: 5, total_steps: 5,
      logs: [
        { step: "Collect diagnostics", status: "ok", at: iso(3 * HOUR_MS), detail: "CPU averaged 94% for 15 minutes; batch-worker pinned one core." },
        { step: "Check service health", status: "ok", at: iso(3 * HOUR_MS - 8000), detail: "Health endpoint returned 200 in 48ms." },
        { step: "Restart approved worker", status: "ok", at: iso(3 * HOUR_MS - 30_000), detail: "batch-worker restarted gracefully." },
        { step: "Verify recovery", status: "ok", at: iso(3 * HOUR_MS - 5 * MINUTE_MS), detail: "CPU held at 38% for 5 consecutive minutes." },
        { step: "Notify stakeholders", status: "ok", at: iso(3 * HOUR_MS - 5 * MINUTE_MS + 9000), detail: "Posted to #ops-alerts; alert resolved." },
      ],
      started_at: iso(3 * HOUR_MS), completed_at: iso(3 * HOUR_MS - 5 * MINUTE_MS), duration_seconds: 48, created_at: iso(3 * HOUR_MS),
    },
    {
      id: "exec-3", playbook_id: "pb-2", playbook_name: "Disk space recovery", triggered_by: "Demo Admin", target: "srv-db-01", incident_id: null,
      status: "running", current_step: 2, total_steps: 4,
      logs: [
        { step: "Audit volume usage", status: "ok", at: iso(4 * MINUTE_MS), detail: "/var/log/postgresql grew 18 GB in 24 hours." },
        { step: "Rotate logs", status: "running", at: iso(1 * MINUTE_MS), detail: "Compressing 6 archived log segments…" },
      ],
      started_at: iso(4 * MINUTE_MS), completed_at: null, duration_seconds: null, created_at: iso(4 * MINUTE_MS),
    },
    {
      id: "exec-4", playbook_id: "pb-4", playbook_name: "Password reset & account unlock", triggered_by: "PulseDesk Copilot", target: "priya.sharma@pulsedesk.example", incident_id: null,
      status: "completed", current_step: 4, total_steps: 4,
      logs: [
        { step: "Verify requester", status: "ok", at: iso(8 * HOUR_MS), detail: "Identity matched directory profile and manager." },
        { step: "Reset credentials", status: "ok", at: iso(8 * HOUR_MS - 6000), detail: "One-time password issued." },
        { step: "Unlock account", status: "ok", at: iso(8 * HOUR_MS - 12_000), detail: "Lockout state cleared." },
        { step: "Confirm with requester", status: "ok", at: iso(8 * HOUR_MS - 22_000), detail: "Requester confirmed success; ticket resolved." },
      ],
      started_at: iso(8 * HOUR_MS), completed_at: iso(8 * HOUR_MS - 22_000), duration_seconds: 22, created_at: iso(8 * HOUR_MS),
    },
  ];

  // --------------------------------------------------------------- predictions
  const predictions: Prediction[] = [
    { id: "pred-1", title: "Disk exhaustion on srv-db-01 within 14 hours", description: "PostgreSQL WAL and logs are growing 18 GB/day; at the current rate the volume reaches 100% before the next archive window.", target_name: "srv-db-01", target_type: "server", metric: "disk_percent", current_value: 92, threshold: 98, trend: "+1.8%/hr", risk_score: 91, confidence: 89, predicted_failure_at: future(14 * HOUR_MS), horizon_hours: 14, recommended_action: "Run the Disk space recovery playbook and enable WAL archiving.", playbook_id: "pb-2", status: "active", factors: ["Log volume +18 GB/day", "Autovacuum running on large table", "No log rotation policy for PostgreSQL"], created_at: iso(50 * MINUTE_MS) },
    { id: "pred-2", title: "Memory exhaustion on WS-FIN-022", description: "Memory usage climbed from 61% to 88% over 6 hours while a legacy spreadsheet add-in leaks handles.", target_name: "WS-FIN-022", target_type: "device", metric: "memory_percent", current_value: 88, threshold: 95, trend: "+4.5%/hr", risk_score: 84, confidence: 82, predicted_failure_at: future(3 * HOUR_MS), horizon_hours: 3, recommended_action: "Restart the leaking add-in host and schedule an application update.", playbook_id: null, status: "active", factors: ["Sustained memory growth", "Device missing antivirus and firewall agents", "Patch compliance 38%"], created_at: iso(35 * MINUTE_MS) },
    { id: "pred-3", title: "CPU saturation on srv-db-01 during nightly backup", description: "Backup window overlaps with the reporting batch job, driving CPU above threshold for 3 straight nights.", target_name: "srv-db-01", target_type: "server", metric: "cpu_percent", current_value: 79, threshold: 92, trend: "+6%/night", risk_score: 72, confidence: 77, predicted_failure_at: future(20 * HOUR_MS), horizon_hours: 20, recommended_action: "Stagger the reporting job after the backup window.", playbook_id: "pb-1", status: "acknowledged", factors: ["Backup job at 01:00", "Reporting batch at 01:15", "Connection pool at 88%"], created_at: iso(5 * HOUR_MS) },
    { id: "pred-4", title: "Disk fill on vm-build-07 from CI artifacts", description: "Build artifacts are retained for 30 days and consume 71% of the volume.", target_name: "vm-build-07", target_type: "server", metric: "disk_percent", current_value: 71, threshold: 90, trend: "+2.1%/day", risk_score: 58, confidence: 74, predicted_failure_at: future(4 * DAY_MS), horizon_hours: 96, recommended_action: "Shorten artifact retention to 7 days and clean workspace caches.", playbook_id: "pb-2", status: "active", factors: ["Artifact retention 30 days", "Workspace cache never pruned"], created_at: iso(9 * HOUR_MS) },
    { id: "pred-5", title: "SLA breach risk on payroll tickets", description: "3 open payroll tickets are trending toward breach because first response exceeds target on weekends.", target_name: "Payroll", target_type: "service", metric: "first_response_minutes", current_value: 42, threshold: 30, trend: "+8 min/day", risk_score: 66, confidence: 80, predicted_failure_at: future(8 * HOUR_MS), horizon_hours: 8, recommended_action: "Enable weekend on-call routing for the payroll queue.", playbook_id: null, status: "active", factors: ["Weekend staffing gap", "No auto-triage for payroll category"], created_at: iso(2 * HOUR_MS) },
    { id: "pred-6", title: "Cloud licence spend overrun in Q1", description: "135 inactive Microsoft 365 E5 licences will add $8.1k to Q1 spend if unreclaimed.", target_name: "Contoso Manufacturing", target_type: "tenant", metric: "monthly_licence_cost", current_value: 48600, threshold: 52000, trend: "+3.2%/month", risk_score: 61, confidence: 86, predicted_failure_at: future(18 * DAY_MS), horizon_hours: 432, recommended_action: "Reclaim inactive E5 licences and downgrade shared-mailbox users.", playbook_id: null, status: "active", factors: ["No sign-in for 90+ days on 84 accounts", "Duplicate E5 and E3 assignments"], created_at: iso(18 * HOUR_MS) },
  ];

  // --------------------------------------------------------------- AIRE events
  const aireEvents: AireEvent[] = [
    { id: "air-1", kind: "self_heal", title: "Isolated WS-LEGAL-006 and rotated credentials", description: "ARISE auto-response contained a ransomware attempt in 14 seconds.", status: "auto_resolved", confidence: 97, autonomy_level: "autonomous", source: "ARISE", entity_type: "device", entity_id: "dev-13", created_at: iso(37 * MINUTE_MS), resolved_at: iso(33 * MINUTE_MS) },
    { id: "air-2", kind: "playbook", title: "High CPU remediation on srv-app-01", description: "Restarted batch-worker after sustained CPU saturation and verified recovery.", status: "auto_resolved", confidence: 93, autonomy_level: "supervised", source: "AIRE Playbooks", entity_type: "server", entity_id: "srv-app-01", created_at: iso(3 * HOUR_MS), resolved_at: iso(3 * HOUR_MS - 5 * MINUTE_MS) },
    { id: "air-3", kind: "prediction", title: "Predicted disk exhaustion on srv-db-01", description: "Disk growth model forecasts 100% usage in 14 hours; playbook suggested for approval.", status: "pending_approval", confidence: 89, autonomy_level: "supervised", source: "AIRE Predictive", entity_type: "server", entity_id: "srv-db-01", created_at: iso(50 * MINUTE_MS), resolved_at: null },
    { id: "air-4", kind: "ticket_triage", title: "Routed 'Payroll portal returns error 500' to Platform team", description: "Classified as Critical software incident and linked to incident inc-1.", status: "auto_resolved", confidence: 91, autonomy_level: "autonomous", source: "AIRE Triage", entity_type: "ticket", entity_id: "t-1002", created_at: iso(4 * HOUR_MS), resolved_at: iso(4 * HOUR_MS) },
    { id: "air-5", kind: "self_heal", title: "Cleared stuck print spooler on WS-HR-003", description: "Detected 42 queued jobs and automatically restarted the spooler service.", status: "auto_resolved", confidence: 95, autonomy_level: "autonomous", source: "ARISE", entity_type: "device", entity_id: "dev-8", created_at: iso(6 * HOUR_MS), resolved_at: iso(6 * HOUR_MS - 40_000) },
    { id: "air-6", kind: "escalation", title: "Escalated unusual DNS volume from SRV-DB-01", description: "Confidence below autonomous threshold — routed to the on-call security engineer.", status: "pending_approval", confidence: 84, autonomy_level: "advisory", source: "AIRE Predictive", entity_type: "server", entity_id: "srv-db-01", created_at: iso(54 * MINUTE_MS), resolved_at: null },
    { id: "air-7", kind: "playbook", title: "Password reset for priya.sharma@ via Copilot", description: "Tier-1 password reset and account unlock completed in 22 seconds.", status: "auto_resolved", confidence: 98, autonomy_level: "autonomous", source: "PulseDesk Copilot", entity_type: "ticket", entity_id: "t-1003", created_at: iso(8 * HOUR_MS), resolved_at: iso(8 * HOUR_MS - 22_000) },
    { id: "air-8", kind: "self_heal", title: "Reverted unsupported Chrome policy on 3 devices", description: "Drift detection restored the approved browser baseline.", status: "auto_resolved", confidence: 92, autonomy_level: "autonomous", source: "ARISE", entity_type: "device", entity_id: "dev-9", created_at: iso(22 * HOUR_MS), resolved_at: iso(22 * HOUR_MS - 50_000) },
    { id: "air-9", kind: "prediction", title: "Predicted memory exhaustion on WS-FIN-022", description: "Memory growth model forecasts threshold breach in 3 hours.", status: "observing", confidence: 82, autonomy_level: "advisory", source: "AIRE Predictive", entity_type: "device", entity_id: "dev-2", created_at: iso(34 * MINUTE_MS), resolved_at: null },
  ];

  const aireResolutions = [
    { id: "res-1", title: "Isolated WS-LEGAL-006 (ransomware attempt)", confidence: 97, playbook: "Compromised endpoint isolation", duration_seconds: 9, resolved_at: iso(33 * MINUTE_MS) },
    { id: "res-2", title: "High CPU on srv-app-01", confidence: 93, playbook: "High CPU remediation", duration_seconds: 48, resolved_at: iso(3 * HOUR_MS - 5 * MINUTE_MS) },
    { id: "res-3", title: "Stuck print spooler on WS-HR-003", confidence: 95, playbook: "Windows spooler self-heal", duration_seconds: 12, resolved_at: iso(6 * HOUR_MS - 40_000) },
    { id: "res-4", title: "Password reset for priya.sharma@", confidence: 98, playbook: "Password reset & account unlock", duration_seconds: 22, resolved_at: iso(8 * HOUR_MS - 22_000) },
    { id: "res-5", title: "Drifted Chrome policy on 3 devices", confidence: 92, playbook: "Baseline drift remediation", duration_seconds: 31, resolved_at: iso(22 * HOUR_MS - 50_000) },
  ];

  const feedback: PlatformState["feedback"] = [
    { id: "fb-1", source: "Copilot", rating: "helpful", comment: "Instantly explained why db-01 was slow and linked the disk prediction.", created_at: iso(2 * HOUR_MS) },
    { id: "fb-2", source: "AIRE", rating: "helpful", comment: "The endpoint isolation was fast and forensics were already captured.", created_at: iso(4 * HOUR_MS) },
    { id: "fb-3", source: "Copilot", rating: "not_helpful", comment: "Ticket title was too generic; I had to edit it afterwards.", created_at: iso(7 * HOUR_MS) },
    { id: "fb-4", source: "Playbooks", rating: "helpful", comment: "Disk recovery freed 22 GB on db-01 without any downtime.", created_at: iso(9 * HOUR_MS) },
    { id: "fb-5", source: "Copilot", rating: "helpful", comment: "The generated PowerShell disk check script was ready to review.", created_at: iso(12 * HOUR_MS) },
    { id: "fb-6", source: "AIRE", rating: "helpful", comment: "SLA prediction for payroll was accurate; we added weekend cover.", created_at: iso(20 * HOUR_MS) },
    { id: "fb-7", source: "Playbooks", rating: "not_helpful", comment: "VPN triage needs the gateway health check to retry once.", created_at: iso(28 * HOUR_MS) },
  ];

  // ----------------------------------------------------------------- invoices
  const invoicePeriods = [
    { period: monthKeyFrom(nowMs, 0), status: "Due" as const, dueInDays: 9, issuedDaysAgo: 5 },
    { period: monthKeyFrom(nowMs, -1), status: "Paid" as const, dueInDays: 0, issuedDaysAgo: 35 },
    { period: monthKeyFrom(nowMs, -1), status: "Overdue" as const, dueInDays: 0, issuedDaysAgo: 40 },
    { period: monthKeyFrom(nowMs, -1), status: "Paid" as const, dueInDays: 0, issuedDaysAgo: 36 },
    { period: monthKeyFrom(nowMs, -1), status: "Paid" as const, dueInDays: 0, issuedDaysAgo: 34 },
    { period: monthKeyFrom(nowMs, -1), status: "Overdue" as const, dueInDays: 0, issuedDaysAgo: 48 },
    { period: monthKeyFrom(nowMs, -1), status: "Paid" as const, dueInDays: 0, issuedDaysAgo: 33 },
    { period: monthKeyFrom(nowMs, -1), status: "Paid" as const, dueInDays: 0, issuedDaysAgo: 31 },
  ];
  let invoiceSeq = 0;
  const invoices: TenantInvoice[] = [];
  tenants.forEach((tenant, i) => {
    for (let m = 0; m < 2; m += 1) {
      if (i > 3 && m === 1) continue;
      const period = monthKeyFrom(nowMs, -m);
      invoiceSeq += 1;
      const status = m === 0 ? (i === 5 || i === 7 ? "Overdue" : "Due") : (i === 4 ? "Overdue" : "Paid");
      const issuedMs = m === 0 ? (5 - i) * DAY_MS : (33 + i * 2) * DAY_MS;
      invoices.push({
        id: `inv-${invoiceSeq}`,
        tenant_id: tenant.id,
        tenant_name: tenant.name,
        number: `INV-2026-${String(1040 + invoiceSeq).padStart(4, "0")}`,
        period,
        amount: tenant.mrr,
        status,
        issued_at: iso(issuedMs),
        due_at: m === 0 ? future((9 - i) * DAY_MS) : iso(issuedMs - 14 * DAY_MS),
        paid_at: status === "Paid" ? iso(issuedMs - 4 * DAY_MS) : null,
        line_items: [
          { description: `${tenant.plan} plan — ${tenant.name}`, quantity: 1, unit_price: Math.round(tenant.mrr * 0.72), amount: Math.round(tenant.mrr * 0.72) },
          { description: `Managed endpoints (${tenant.endpoints})`, quantity: tenant.endpoints, unit_price: 6, amount: tenant.endpoints * 6 },
          { description: "AIRE automation add-on", quantity: 1, unit_price: Math.max(0, tenant.mrr - Math.round(tenant.mrr * 0.72) - tenant.endpoints * 6), amount: Math.max(0, tenant.mrr - Math.round(tenant.mrr * 0.72) - tenant.endpoints * 6) },
        ],
      });
    }
  });
  void invoicePeriods;

  // ------------------------------------------------------------- cost findings
  const costFindings: CostFinding[] = [
    { id: "cost-1", category: "Licensing", title: "135 inactive Microsoft 365 E5 licences", description: "84 accounts have not signed in for 90+ days and 51 more hold duplicate E3/E5 assignments.", resource: "Microsoft 365 E5", tenant_id: "ten-1", tenant_name: "Contoso Manufacturing", current_monthly_cost: 7695, projected_monthly_savings: 4610, projected_annual_savings: 55320, effort: "Low", risk: "Low", status: "open", recommendation: "Reclaim licences from inactive accounts and downgrade shared-mailbox users to E3.", created_at: iso(2 * DAY_MS) },
    { id: "cost-2", category: "Compute", title: "Idle non-production virtual machines", description: "11 test and staging VMs averaged under 3% CPU for the last 30 days.", resource: "Azure VMs (dev/test)", tenant_id: "ten-5", tenant_name: "Initech Software", current_monthly_cost: 3820, projected_monthly_savings: 2290, projected_annual_savings: 27480, effort: "Low", risk: "Low", status: "open", recommendation: "Enable auto-shutdown schedules and right-size 4 oversized instances.", created_at: iso(3 * DAY_MS) },
    { id: "cost-3", category: "Storage", title: "Duplicate backup snapshots older than 90 days", description: "47 snapshots are superseded by newer copies but still billed at premium storage rates.", resource: "Backup vault snapshots", tenant_id: "ten-2", tenant_name: "Northwind Retail", current_monthly_cost: 2140, projected_monthly_savings: 1180, projected_annual_savings: 14160, effort: "Medium", risk: "Low", status: "in_progress", recommendation: "Apply a 90-day retention policy with one monthly archive tier copy.", created_at: iso(5 * DAY_MS) },
    { id: "cost-4", category: "SaaS", title: "Overlapping project management subscriptions", description: "Three teams pay for both Asana and Monday.com with fewer than 20% active usage in one tool.", resource: "Asana + Monday.com", tenant_id: "ten-7", tenant_name: "Wayne Enterprises", current_monthly_cost: 1480, projected_monthly_savings: 740, projected_annual_savings: 8880, effort: "Medium", risk: "Medium", status: "open", recommendation: "Consolidate on the platform with higher engagement and negotiate an annual rate.", created_at: iso(7 * DAY_MS) },
    { id: "cost-5", category: "Cloud", title: "Unattached managed disks in production subscription", description: "23 premium SSD disks are not attached to any VM but continue to incur charges.", resource: "Azure Managed Disks", tenant_id: "ten-4", tenant_name: "Globex Financial", current_monthly_cost: 1930, projected_monthly_savings: 1930, projected_annual_savings: 23160, effort: "Low", risk: "Low", status: "applied", recommendation: "Snapshot once for retention, then delete unattached disks.", created_at: iso(11 * DAY_MS) },
    { id: "cost-6", category: "Network", title: "Over-provisioned ExpressRoute egress bandwidth", description: "Peak egress uses 28% of provisioned bandwidth across both circuits.", resource: "ExpressRoute circuits", tenant_id: "ten-3", tenant_name: "Acme Health", current_monthly_cost: 2600, projected_monthly_savings: 910, projected_annual_savings: 10920, effort: "High", risk: "Medium", status: "open", recommendation: "Downgrade one circuit tier after the next 30-day utilisation review.", created_at: iso(13 * DAY_MS) },
    { id: "cost-7", category: "SaaS", title: "Unused Adobe Creative Cloud seats", description: "26 seats have not launched any application in 60 days.", resource: "Adobe Creative Cloud", tenant_id: "ten-3", tenant_name: "Acme Health", current_monthly_cost: 1560, projected_monthly_savings: 780, projected_annual_savings: 9360, effort: "Low", risk: "Low", status: "open", recommendation: "Reassign licences to the marketing waitlist and drop 12 seats at renewal.", created_at: iso(15 * DAY_MS) },
    { id: "cost-8", category: "Licensing", title: "Devices with both Intune and third-party MDM", description: "62 macOS devices are enrolled in two MDM platforms, doubling per-device licence cost.", resource: "MDM licences", tenant_id: "ten-6", tenant_name: "Stark Logistics", current_monthly_cost: 930, projected_monthly_savings: 620, projected_annual_savings: 7440, effort: "High", risk: "Medium", status: "dismissed", recommendation: "Retire the secondary MDM after migrating 12 remaining devices.", created_at: iso(18 * DAY_MS) },
  ];

  // ------------------------------------------------------------- integrations
  const connectedDefs: Array<{ id: string; label: string; by: string; daysAgo: number; sync: string; records: number }> = [
    { id: "microsoft-365", label: "contoso.onmicrosoft.com", by: "Demo Admin", daysAgo: 34, sync: "5 minutes", records: 18420 },
    { id: "microsoft-intune", label: "Contoso Intune", by: "Demo Admin", daysAgo: 34, sync: "5 minutes", records: 6420 },
    { id: "microsoft-defender", label: "Defender for Endpoint", by: "Nadia Farouk", daysAgo: 21, sync: "Real-time", records: 9840 },
    { id: "microsoft-teams", label: "#ops-alerts, #security-incidents", by: "Nadia Farouk", daysAgo: 21, sync: "Real-time", records: 1240 },
    { id: "slack", label: "pulsedesk-it.slack.com", by: "Rohan Mehta", daysAgo: 14, sync: "Real-time", records: 860 },
    { id: "jira-service-management", label: "pulsedesk.atlassian.net", by: "Demo Admin", daysAgo: 12, sync: "15 minutes", records: 2140 },
    { id: "datadog", label: "contoso-prod", by: "Rohan Mehta", daysAgo: 9, sync: "5 minutes", records: 14600 },
    { id: "github", label: "pulsedesk-org", by: "Rohan Mehta", daysAgo: 8, sync: "Real-time", records: 520 },
    { id: "google-workspace", label: "pulsedesk.io", by: "Demo Admin", daysAgo: 6, sync: "15 minutes", records: 4820 },
    { id: "crowdstrike", label: "Falcon — EU-1", by: "Nadia Farouk", daysAgo: 4, sync: "Real-time", records: 3100 },
  ];
  const connections: IntegrationConnection[] = connectedDefs
    .filter((def) => INTEGRATION_CATALOG.some((item) => item.id === def.id))
    .map((def, i) => ({
      id: `conn-${i + 1}`,
      integration_id: def.id,
      status: i === 6 ? "error" : "connected",
      account_label: def.label,
      connected_by: def.by,
      connected_at: iso(def.daysAgo * DAY_MS),
      last_sync_at: i === 6 ? iso(3 * HOUR_MS) : iso((i + 1) * 2 * MINUTE_MS),
      sync_frequency: def.sync,
      records_synced: def.records,
    }));

  // ------------------------------------------------------------- cloud sync
  const cloudConnections: CloudSyncConnection[] = [
    {
      id: "cloud-1", provider: "microsoft365", name: "Microsoft 365 — Contoso", status: "connected", tenant_domain: "contoso.onmicrosoft.com",
      last_sync_at: iso(4 * MINUTE_MS), next_sync_at: future(11 * MINUTE_MS), sync_frequency: "15 minutes", webhook_status: "active",
      records_synced: 28450, users_synced: 510, devices_synced: 332,
      features: { delta_sync: true, webhooks: true, aire_predictive: true },
    },
    {
      id: "cloud-2", provider: "google_workspace", name: "Google Workspace — PulseDesk", status: "connected", tenant_domain: "pulsedesk.io",
      last_sync_at: iso(9 * MINUTE_MS), next_sync_at: future(6 * MINUTE_MS), sync_frequency: "15 minutes", webhook_status: "active",
      records_synced: 12680, users_synced: 240, devices_synced: 118,
      features: { delta_sync: true, webhooks: true, aire_predictive: true },
    },
  ];

  const cloudRuns: CloudSyncRun[] = [
    { id: "run-1", provider: "microsoft365", started_at: iso(4 * MINUTE_MS + 18_000), completed_at: iso(4 * MINUTE_MS), status: "completed", records_processed: 612, changes_detected: 9, duration_seconds: 18, trigger: "scheduled" },
    { id: "run-2", provider: "google_workspace", started_at: iso(9 * MINUTE_MS + 11_000), completed_at: iso(9 * MINUTE_MS), status: "completed", records_processed: 244, changes_detected: 3, duration_seconds: 11, trigger: "scheduled" },
    { id: "run-3", provider: "microsoft365", started_at: iso(19 * MINUTE_MS + 16_000), completed_at: iso(19 * MINUTE_MS), status: "completed", records_processed: 488, changes_detected: 7, duration_seconds: 16, trigger: "webhook" },
    { id: "run-4", provider: "google_workspace", started_at: iso(24 * MINUTE_MS + 14_000), completed_at: iso(24 * MINUTE_MS), status: "completed", records_processed: 201, changes_detected: 2, duration_seconds: 14, trigger: "webhook" },
    { id: "run-5", provider: "microsoft365", started_at: iso(34 * MINUTE_MS + 21_000), completed_at: iso(34 * MINUTE_MS), status: "completed", records_processed: 530, changes_detected: 11, duration_seconds: 21, trigger: "scheduled" },
    { id: "run-6", provider: "microsoft365", started_at: iso(3 * HOUR_MS + 70 * 1000), completed_at: iso(3 * HOUR_MS), status: "failed", records_processed: 120, changes_detected: 0, duration_seconds: 70, trigger: "scheduled" },
    { id: "run-7", provider: "google_workspace", started_at: iso(49 * MINUTE_MS + 12_000), completed_at: iso(49 * MINUTE_MS), status: "completed", records_processed: 230, changes_detected: 4, duration_seconds: 12, trigger: "scheduled" },
    { id: "run-8", provider: "microsoft365", started_at: iso(DAY_MS + 19_000), completed_at: iso(DAY_MS), status: "completed", records_processed: 1450, changes_detected: 38, duration_seconds: 19, trigger: "manual" },
  ];

  // ----------------------------------------------------------- maturity history
  const maturityAssessments: PlatformState["maturityAssessments"] = [
    { id: "mat-1", created_at: iso(150 * DAY_MS), answers: buildMaturityAnswers(2) },
    { id: "mat-2", created_at: iso(60 * DAY_MS), answers: buildMaturityAnswers(2.6) },
    { id: "mat-3", created_at: iso(6 * DAY_MS), answers: buildMaturityAnswers(3.05) },
  ];

  // -------------------------------------------------- previous simulations
  const simulations: PlatformState["simulations"] = [
    {
      id: "sim-1", simulation_id: "ransomware", name: "Ransomware outbreak", kind: "attack", status: "completed",
      summary: "All 8 Mythos defense layers engaged. The payload was contained on the canary endpoint before lateral movement; no production impact.",
      timeline: [
        { at_offset_seconds: 0, label: "Simulated payload execution", status: "completed", detail: "Synthetic encryption behaviour started on canary host LAB-SIM-01." },
        { at_offset_seconds: 3, label: "Endpoint behaviour blocked", status: "blocked", detail: "Layer 2 blocked the shadow-copy deletion API call." },
        { at_offset_seconds: 6, label: "Host isolated automatically", status: "detected", detail: "Layer 3 removed the host from the network, keeping management access." },
        { at_offset_seconds: 14, label: "Credentials rotated & forensics captured", status: "mitigated", detail: "Layer 7 revoked sessions and captured volatile evidence." },
      ],
      metrics: { "Mean time to detect": "3s", "Mean time to contain": "9s", "Layers engaged": "7 of 8", "Production impact": "None" },
      created_at: iso(5 * DAY_MS),
    },
    {
      id: "sim-2", simulation_id: "disk-fill", name: "Disk fill", kind: "stress", status: "completed",
      summary: "Stress profile filled the data volume to 94% within six simulated hours. AIRE raised a prediction at hour four and proposed the disk recovery playbook.",
      timeline: [
        { at_offset_seconds: 0, label: "Log growth injected", status: "completed", detail: "Simulated 18 GB/day growth on /var." },
        { at_offset_seconds: 14400, label: "Prediction raised", status: "detected", detail: "AIRE forecast threshold breach in 2.5 hours with 87% confidence." },
        { at_offset_seconds: 18000, label: "Playbook proposed", status: "mitigated", detail: "Disk space recovery playbook queued for approval." },
      ],
      metrics: { "Peak disk usage": "94%", "Prediction lead time": "6h", "Playbook confidence": "87%", "Alerts generated": 2 },
      created_at: iso(9 * DAY_MS),
    },
  ];

  return {
    devices,
    securityEvents,
    indicators,
    vulnerabilities,
    controls,
    risks,
    policies,
    patches,
    deployments,
    playbooks,
    executions,
    predictions,
    aireEvents,
    aireResolutions,
    feedback,
    tenants,
    invoices,
    costFindings,
    connections,
    cloudConnections,
    cloudRuns,
    branding: {
      brand_name: "PulseDesk",
      logo_text: "PD",
      primary_color: "#8B5CF6",
      secondary_color: "#22D3EE",
      custom_domain: null,
      support_email: "support@pulsedesk.example",
      support_url: "https://pulsedesk.net",
      footer_text: "Powered by PulseDesk — AI-native IT operations",
      portal_headline: "How can we help you today?",
      updated_at: iso(12 * DAY_MS),
    },
    maturityAssessments,
    simulations,
    completedSetupSteps: ["deploy-agent", "connect-cloud", "sync-devices", "copilot"],
    autonomyMode: "supervised",
    runbooks: [],
    counters: { ticket: 1010, invoice: invoices.length, event: aireEvents.length, execution: executions.length },
  };
}

function monthKeyFrom(nowMs: number, offset: number): string {
  const d = new Date(nowMs);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + offset);
  return d.toISOString().slice(0, 7);
}

/** Build an answer map whose per-dimension averages approximate `level` (1–4). */
export function buildMaturityAnswers(level: number): Record<string, number> {
  const dims: Record<string, number[]> = {
    strategy: [3, 3, 2],
    service: [4, 4, 3],
    infrastructure: [3, 3, 3],
    security: [3, 3, 2],
    automation: [3, 2, 3],
    experience: [3, 3, 2],
  };
  const answers: Record<string, number> = {};
  let idx = 0;
  for (const [dim, offsets] of Object.entries(dims)) {
    offsets.forEach((offset, q) => {
      const value = clamp(Math.round(level + (offset - 3) + (seeded(idx + level * 7) - 0.5) * 0.8), 1, 4);
      answers[`q-${dim}-${q + 1}`] = value;
      idx += 1;
    });
  }
  return answers;
}

/** Helper for the server route: derive the amount of a new invoice from a tenant. */
export function invoiceAmountForTenant(tenant: Tenant): number {
  return tenant.mrr;
}

export function totalSeats(tenants: Tenant[]): number {
  return sum(tenants.map((t) => t.users));
}

export { round as roundNumber };
