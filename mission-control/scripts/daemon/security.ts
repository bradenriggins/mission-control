import path from "path";

// ─── Credential Scrubbing ────────────────────────────────────────────────────

const CREDENTIAL_PATTERNS = [
  // API keys: sk-..., key-..., ak-...
  /\b(sk|key|ak|api[_-]?key)[_-][\w-]{20,}\b/gi,
  // Bearer tokens
  /Bearer\s+[\w\-.~+/]+=*/gi,
  // Base64 blobs (40+ chars, likely secrets)
  /\b[A-Za-z0-9+/]{40,}={0,2}\b/g,
  // AWS-style keys
  /\bAKIA[A-Z0-9]{16}\b/g,
  // Generic password patterns
  /password\s*[:=]\s*\S+/gi,
  // Email:password combos
  /[\w.+-]+@[\w-]+\.[\w.]+:[\S]+/g,
  // GitHub tokens
  /\bgh[ps]_[A-Za-z0-9_]{36,}\b/g,
  // npm tokens
  /\bnpm_[A-Za-z0-9]{36,}\b/g,
  // Slack tokens (bot, user, app, session)
  /\bxox[bpas]-[\w-]{10,}\b/g,
  // Stripe keys (secret + restricted, live + test)
  /\b[sr]k_(live|test)_[A-Za-z0-9]{20,}\b/g,
  // Anthropic API keys
  /\bsk-ant-[\w-]{20,}\b/g,
  // SSH private key markers
  /-----BEGIN\s+(RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/g,
  // Database connection strings (postgres, mysql, mongodb, redis)
  /\b(postgres|mysql|mongodb(\+srv)?|redis):\/\/[^\s]+/gi,
  // Generic token= patterns
  /\btoken\s*[:=]\s*[\w\-.~+/]{20,}/gi,
];

/**
 * Scrub credentials from text before logging or storing.
 * Replaces matches with [REDACTED].
 */
export function scrubCredentials(text: string): string {
  let result = text;
  for (const pattern of CREDENTIAL_PATTERNS) {
    result = result.replace(pattern, "[REDACTED]");
  }
  return result;
}

// ─── Path Validation ─────────────────────────────────────────────────────────

/**
 * Validate that a file path resolves within the workspace root.
 * Prevents path traversal attacks (e.g., ../../etc/passwd).
 */
export function validatePathWithinWorkspace(
  filePath: string,
  workspaceRoot: string
): boolean {
  const resolved = path.resolve(workspaceRoot, filePath);
  const normalizedRoot = path.resolve(workspaceRoot);
  return resolved.startsWith(normalizedRoot + path.sep) || resolved === normalizedRoot;
}

// ─── Prompt Sanitization ─────────────────────────────────────────────────────

const MAX_PROMPT_LENGTH = 100_000; // 100KB max prompt

export const CHCP_TEAMMATE_EMAIL_ALLOWLIST = [
  "abeard@chcp.edu",
  "alhernandez@chcp.edu",
  "ddurston@chcp.edu",
  "rhartman@chcp.edu",
  "gsanchez@chcp.edu",
  "twarren@chcp.edu",
  "knguyen@chcp.edu",
  "kmccarty@chcp.edu",
  "briggins@chcp.edu",
] as const;

export type PromptPrivacyFinding =
  | "email"
  | "phone"
  | "ssn"
  | "student_id_label"
  | "student_name_label"
  | "student_education_record_context"
  | "unknown_raw_student_record";

export interface PromptPrivacyPreflightResult {
  ok: boolean;
  findings: PromptPrivacyFinding[];
  message?: string;
}

const TEAMMATE_EMAILS = new Set<string>(CHCP_TEAMMATE_EMAIL_ALLOWLIST);
const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PHONE_PATTERN = /\b(?:\+?1[-.\s])?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/i;
const SSN_PATTERN = /\b\d{3}-\d{2}-\d{4}\b/;
const STUDENT_ID_LABEL_PATTERN = /\b(?:student|learner|sis)[\s_-]*(?:user[\s_-]*)?(?:id|number|#)\s*[:=#-]?\s*(?:SIS[-_\s]?)?[SNA]?\d{5,12}\b/i;
const STUDENT_NAME_LABEL_PATTERN = /\b(?:student|learner)\s*(?:name)?\s*[:=]\s*[A-Z][a-z]+(?:[-'][A-Z][a-z]+)?(?:\s+[A-Z][a-z]+(?:[-'][A-Z][a-z]+)?){1,3}\b/i;
const PERSON_NAME_PATTERN = /\b[A-Z][a-z]+(?:[-'][A-Z][a-z]+)?(?:\s+[A-Z][a-z]+(?:[-'][A-Z][a-z]+)?){1,3}\b/g;
const INITIAL_LAST_PATTERN = /\b[A-Z]\.\s*[A-Z][a-z]+(?:[-'][A-Z][a-z]+)?\b/g;
const EDUCATION_RECORD_FACT_PATTERN = /\b(?:got|scored?|score|grade|current\s+grade|final\s+grade|earned|received|missing|missed|late|submitted|unsubmitted|incomplete|completed|completion|progress|attempts?|needs\s+outreach|outreach|intervention|check[-\s]?in|dropped|failed|passed|attendance|absent)\b/i;
const GRADE_SCORE_FACT_PATTERN = /\b(?:got|scored?|score|grade|current\s+grade|final\s+grade|earned|received|failed|passed)\b/i;
const EDUCATION_RECORD_OBJECT_PATTERN = /\b(?:mindtap|cengage|canvas|quiz|exam|assignment|homework|module|gradebook|speedgrader|submission|attempt|course\s+record|student\s+record)\b/i;
const ACADEMIC_MEASURE_PATTERN = /(?:\b(?:points?|percent|%)\b|(?:^|[^A-Za-z0-9])(?:[0-9]{1,3}(?:\.[0-9]+)?%?|[A-F][+-]?)(?:$|[^A-Za-z0-9]))/i;
const COURSE_IDENTIFIER_PATTERN = /\b[A-Z]{2,6}\s*-?\s*\d{2,4}[A-Z]?\b/;

const TEAM_MEMBER_NAMES = new Set([
  "amy beard",
  "aleida hernandez",
  "dawn durston",
  "rachael hartman",
  "gustavo sanchez",
  "kelly nguyen",
  "takara warren",
  "braden riggins",
  "kevin mccarty",
]);

const NON_STUDENT_NAME_SHAPES = new Set([
  "mission control",
  "standard operating",
  "current task",
  "task id",
  "acceptance criteria",
  "definition done",
  "estimated time",
  "previous project",
  "project run",
  "field ops",
  "field tasks",
  "recent executions",
  "connected services",
  "active missions",
  "retry instructions",
  "previous failure",
  "subtask progress",
  "completed tasks",
  "failed timed",
  "run progress",
]);

const NON_STUDENT_NAME_WORDS = new Set([
  "canvas",
  "cengage",
  "chcp",
  "content",
  "course",
  "courses",
  "drive",
  "exercise",
  "file",
  "files",
  "gmail",
  "google",
  "hitt",
  "hprs",
  "mbcc",
  "mindtap",
  "oauth",
  "phase",
  "picker",
  "product",
  "quiz",
  "select",
  "source",
  "ui",
  "vps",
  "wave",
  "wlo",
  "workspace",
]);

function uniqueFindings(findings: PromptPrivacyFinding[]): PromptPrivacyFinding[] {
  return Array.from(new Set(findings));
}

function emailsIn(text: string): string[] {
  return Array.from(new Set((text.match(EMAIL_PATTERN) ?? []).map((email) => email.toLowerCase())));
}

function allEmailsAreTeammates(text: string): boolean {
  const emails = emailsIn(text);
  return emails.length > 0 && emails.every((email) => TEAMMATE_EMAILS.has(email));
}

function allowedPersonIdentifier(value: string): boolean {
  const normalized = value.toLowerCase().replace(/\s+/g, " ").trim();
  const words = normalized.split(" ");
  return TEAM_MEMBER_NAMES.has(normalized)
    || NON_STUDENT_NAME_SHAPES.has(normalized)
    || words.some((word) => NON_STUDENT_NAME_WORDS.has(word));
}

function personNameOccurrences(text: string): Array<{ value: string; start: number; end: number }> {
  const occurrences: Array<{ value: string; start: number; end: number }> = [];
  for (const match of text.matchAll(PERSON_NAME_PATTERN)) {
    const value = match[0];
    if (allowedPersonIdentifier(value)) continue;
    const start = match.index ?? 0;
    occurrences.push({ value, start, end: start + value.length });
  }
  for (const match of text.matchAll(INITIAL_LAST_PATTERN)) {
    const value = match[0];
    const lastName = value.split(/\s+/).pop()?.toLowerCase() ?? "";
    if ([...TEAM_MEMBER_NAMES].some((name) => name.split(" ").pop() === lastName)) continue;
    const start = match.index ?? 0;
    occurrences.push({ value, start, end: start + value.length });
  }
  return occurrences;
}

function hasStudentEducationRecordContext(text: string): boolean {
  for (const occurrence of personNameOccurrences(text)) {
    const before = text.slice(Math.max(0, occurrence.start - 120), occurrence.start);
    const after = text.slice(occurrence.end, Math.min(text.length, occurrence.end + 120));
    const window = `${before}${occurrence.value}${after}`;
    if (!EDUCATION_RECORD_FACT_PATTERN.test(window)) continue;
    if (
      EDUCATION_RECORD_OBJECT_PATTERN.test(window)
      || COURSE_IDENTIFIER_PATTERN.test(window)
      || /\bstudents?\b/i.test(window)
      || (GRADE_SCORE_FACT_PATTERN.test(window) && ACADEMIC_MEASURE_PATTERN.test(window))
    ) {
      return true;
    }
  }
  return false;
}

function hasDelimitedStudentRecordRow(text: string): boolean {
  for (const line of text.split(/\r?\n/)) {
    if (!/[,\t|;]/.test(line)) continue;
    const cells = line.split(/[,\t|;]/).map((cell) => cell.trim()).filter(Boolean);
    if (cells.length < 2 || cells.length > 6) continue;
    const firstCell = cells[0].replace(/^["']|["']$/g, "").trim();
    const firstCellIsName = /^[A-Z][a-z]+(?:[-'][A-Z][a-z]+)?(?:\s+[A-Z][a-z]+(?:[-'][A-Z][a-z]+)?){1,3}$/.test(firstCell);
    if (!firstCellIsName || allowedPersonIdentifier(firstCell)) continue;
    const hasGradeOrId = cells.some((cell) => /^(?:[0-9]{1,3}(?:\.[0-9]+)?%?|[A-F][+-]?|(?:SIS[-_\s]?)?[SNA]\d{5,10})$/i.test(cell));
    if (hasGradeOrId) return true;
  }
  return false;
}

function promptPrivacyMessage(findings: PromptPrivacyFinding[]): string {
  const labels = findings.join(", ");
  return [
    `Mission Control blocked before agent spawn because the assembled prompt appears to include protected student data (${labels}).`,
    "Remove raw student PII/FERPA education-record details or replace them with sanitized/tokenized references, then retry.",
    "Teammate email addresses are allowed only when every email is in the explicit CHCP teammate allowlist; other emails must be removed or tokenized.",
  ].join(" ");
}

export function preflightPromptPrivacy(prompt: string): PromptPrivacyPreflightResult {
  const text = String(prompt ?? "");
  const findings: PromptPrivacyFinding[] = [];

  const emails = emailsIn(text);
  if (emails.length > 0 && !allEmailsAreTeammates(text)) findings.push("email");
  if (PHONE_PATTERN.test(text)) findings.push("phone");
  if (SSN_PATTERN.test(text)) findings.push("ssn");
  if (STUDENT_ID_LABEL_PATTERN.test(text)) findings.push("student_id_label");
  if (STUDENT_NAME_LABEL_PATTERN.test(text)) findings.push("student_name_label");
  if (hasStudentEducationRecordContext(text)) findings.push("student_education_record_context");
  if (hasDelimitedStudentRecordRow(text)) findings.push("unknown_raw_student_record");

  const unique = uniqueFindings(findings);
  if (unique.length === 0) return { ok: true, findings: [] };
  return { ok: false, findings: unique, message: promptPrivacyMessage(unique) };
}

export function assertPromptPrivacyPreflight(prompt: string): void {
  const result = preflightPromptPrivacy(prompt);
  if (!result.ok) {
    throw new Error(result.message ?? "Mission Control blocked this task before agent spawn because the assembled prompt appears to include protected student data.");
  }
}

/**
 * Escape content that could break out of the task-context fence.
 * Replaces closing fence tags within the content to prevent injection.
 */
export function escapeFenceContent(content: string): string {
  return content.replace(/<\/task-context>/gi, "<\\/task-context>");
}

/**
 * Wrap task data in delimiters to structurally separate it from agent instructions.
 * This prevents task descriptions from being interpreted as agent commands.
 * Content is escaped to prevent fence breakout via injected closing tags.
 */
export function fenceTaskData(taskData: string): string {
  const escaped = escapeFenceContent(taskData);
  return `<task-context>\n${escaped}\n</task-context>`;
}

/**
 * Enforce maximum prompt length to prevent context stuffing.
 */
export function enforcePromptLimit(prompt: string): string {
  if (prompt.length > MAX_PROMPT_LENGTH) {
    return prompt.slice(0, MAX_PROMPT_LENGTH) + "\n\n[PROMPT TRUNCATED — exceeded 100KB limit]";
  }
  return prompt;
}

// ─── Spawn Safety ────────────────────────────────────────────────────────────

const ALLOWED_BINARIES = ["claude", "claude.cmd", "claude.exe", "codex", "codex.cmd", "codex.exe"];

/**
 * Validate that only the Claude binary is being spawned.
 * Prevents arbitrary command execution.
 */
export function validateBinary(binary: string): boolean {
  const baseName = path.basename(binary).toLowerCase();
  return ALLOWED_BINARIES.includes(baseName);
}

/**
 * Build a safe environment for child processes.
 * Passes PATH, HOME/USERPROFILE, APPDATA, TEMP, and on Windows,
 * SystemRoot/WINDIR/COMSPEC/PATHEXT (required for node.exe).
 * Strips all other env vars to prevent credential leakage.
 */
export function buildSafeEnv(opts?: { agentTeams?: boolean }): Record<string, string> {
  const safeEnv: Record<string, string> = {};

  // Preserve PATH for binary resolution
  if (process.env.PATH) safeEnv.PATH = process.env.PATH;
  if (process.env.Path) safeEnv.Path = process.env.Path;

  // Preserve HOME/USERPROFILE for Claude Code config resolution
  // On Windows, HOME is often undefined — fall back to USERPROFILE
  const home = process.env.HOME || process.env.USERPROFILE;
  if (home) safeEnv.HOME = home;
  if (process.env.USERPROFILE) safeEnv.USERPROFILE = process.env.USERPROFILE;

  // Preserve APPDATA for Windows applications
  if (process.env.APPDATA) safeEnv.APPDATA = process.env.APPDATA;
  if (process.env.LOCALAPPDATA) safeEnv.LOCALAPPDATA = process.env.LOCALAPPDATA;

  // Preserve temp dirs
  if (process.env.TEMP) safeEnv.TEMP = process.env.TEMP;
  if (process.env.TMP) safeEnv.TMP = process.env.TMP;

  // Windows system vars required for node.exe and native modules.
  // Without SystemRoot, node.exe can't resolve system DLLs → silent exit code 1.
  // These are read-only system paths (no secrets).
  if (process.platform === "win32") {
    if (process.env.SystemRoot) safeEnv.SystemRoot = process.env.SystemRoot;
    if (process.env.SYSTEMROOT) safeEnv.SYSTEMROOT = process.env.SYSTEMROOT;
    if (process.env.WINDIR) safeEnv.WINDIR = process.env.WINDIR;
    if (process.env.COMSPEC) safeEnv.COMSPEC = process.env.COMSPEC;
    if (process.env.PATHEXT) safeEnv.PATHEXT = process.env.PATHEXT;
  }

  // Claude Code OAuth token — v2.1.71+ stores the active token in this env
  // var rather than .credentials.json.  The daemon process inherits it from
  // the user's session; child agent processes need it to authenticate.
  if (process.env.CLAUDE_CODE_OAUTH_TOKEN) {
    safeEnv.CLAUDE_CODE_OAUTH_TOKEN = process.env.CLAUDE_CODE_OAUTH_TOKEN;
  }

  // Agent Teams: experimental multi-agent coordination
  if (opts?.agentTeams) {
    safeEnv.CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS = "1";
  }

  return safeEnv;
}
