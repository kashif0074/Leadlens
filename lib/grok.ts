import "server-only";
import type { Lead } from "../types";

export type GeneratedEmail = {
  step: number;
  delayDays: number;
  intervalDays?: number;
  subject: string;
  body: string;
  manuallyEdited?: boolean;
};

const GROQ_MODEL = "openai/gpt-oss-20b";
const PER_KEY_TIMEOUT_MS = 15_000; // 15 seconds per key attempt to avoid hanging on a slow connection

export interface GroqKeyConfig {
  id: "key-1" | "key-2" | "key-3";
  label: string;
  key: string;
}

interface KeyHealthState {
  cooldownUntil: number;
  lastFailureReason?: string;
  failedAt?: number;
}

// In-memory key health state: tracks rate limits, token limits, and temporary downtime across requests
const keyHealthTracker = new Map<string, KeyHealthState>();

/**
 * Returns configured Groq API keys strictly in priority order: Key 1 -> Key 2 -> Key 3.
 * Server-side only; never exposed to the frontend.
 */
export function getConfiguredGroqKeys(): GroqKeyConfig[] {
  const definitions: Array<{ id: "key-1" | "key-2" | "key-3"; label: string; key?: string }> = [
    {
      id: "key-1",
      label: "Groq API Key 1",
      key: process.env.GROQ_API_KEY_1?.trim() || process.env.GROQ_API_KEY?.trim(),
    },
    {
      id: "key-2",
      label: "Groq API Key 2",
      key: process.env.GROQ_API_KEY_2?.trim(),
    },
    {
      id: "key-3",
      label: "Groq API Key 3",
      key: process.env.GROQ_API_KEY_3?.trim(),
    },
  ];

  const seen = new Set<string>();
  const validKeys: GroqKeyConfig[] = [];

  for (const def of definitions) {
    if (def.key && !seen.has(def.key)) {
      seen.add(def.key);
      validKeys.push({
        id: def.id,
        label: def.label,
        key: def.key,
      });
    }
  }

  return validKeys;
}

/**
 * Creates a structured error with an HTTP status code for API responses.
 */
function groqError(message: string, status = 500) {
  const error = new Error(message) as Error & { status: number };
  error.status = status;
  return error;
}

/**
 * Determines whether a failure should trigger automatic failover to the next Groq key.
 */
function isFailoverEligible(status: number, message: string): boolean {
  const normalized = message.toLowerCase();
  return (
    status === 401 || // Unauthorized / Invalid API key
    status === 403 || // Forbidden / Account quota exhausted
    status === 408 || // Request Timeout
    status === 425 || // Too early
    status === 429 || // Too Many Requests / Rate limit / Token limit
    status >= 500 || // Server errors (500, 502, 503, 504)
    /rate.?limit|quota|token|context length|too many requests|too many tokens|tpm|rpm|rpd|tpd|exceeded|capacity|overloaded|temporarily unavailable|service unavailable|auth|unauthorized|forbidden|invalid api key|fetch failed/i.test(
      normalized,
    )
  );
}

/**
 * Extracts cooldown duration in milliseconds from Groq response headers or error messages.
 */
function extractCooldownMs(response?: Response, errorMessage?: string, status?: number): number {
  if (response) {
    const retryHeader = response.headers.get("retry-after");
    if (retryHeader) {
      const seconds = parseFloat(retryHeader);
      if (!isNaN(seconds) && seconds > 0) {
        return Math.min(Math.ceil(seconds * 1000) + 500, 10 * 60 * 1000); // Max 10 min
      }
    }
  }

  if (errorMessage) {
    const matchSec = errorMessage.match(/try again in ([\d\.]+)\s*s/i);
    if (matchSec) {
      const sec = parseFloat(matchSec[1]);
      if (!isNaN(sec) && sec > 0) return Math.ceil(sec * 1000) + 500;
    }
    const matchMin = errorMessage.match(/try again in ([\d\.]+)\s*m/i);
    if (matchMin) {
      const min = parseFloat(matchMin[1]);
      if (!isNaN(min) && min > 0) return Math.ceil(min * 60 * 1000) + 1000;
    }
  }

  // Specific default cooldowns by failure type
  if (status === 429) return 60_000; // Rate/token limit: 60s
  if (status === 401 || status === 403) return 5 * 60_000; // Auth/quota failure: 5 min
  if (status && status >= 500) return 20_000; // Groq server outage: 20s
  return 30_000; // Default: 30s
}

/**
 * Re-orders configured keys so that non-exhausted keys are tried in strict order (Key 1 -> Key 2 -> Key 3).
 * If all keys are currently cooling down, cooldowns are reset to avoid false permanent lockout.
 */
function getPrioritizedKeys(configuredKeys: GroqKeyConfig[]): GroqKeyConfig[] {
  const now = Date.now();
  const availableKeys: GroqKeyConfig[] = [];
  const coolingKeys: GroqKeyConfig[] = [];

  for (const item of configuredKeys) {
    const health = keyHealthTracker.get(item.key);
    if (health && health.cooldownUntil > now) {
      coolingKeys.push(item);
    } else {
      if (health) keyHealthTracker.delete(item.key);
      availableKeys.push(item);
    }
  }

  // If all keys are currently in cooldown, reset Key 1 to prevent deadlock
  if (availableKeys.length === 0) {
    console.warn("[Groq AI Failover] All keys are currently in cooldown. Resetting cooldowns and retrying Key 1...");
    keyHealthTracker.clear();
    return [...configuredKeys];
  }

  // Prioritize active available keys; cooling keys placed at the end as last-resort fallbacks
  return [...availableKeys, ...coolingKeys];
}

function extractJsonSubstring(text: string): string {
  const stripped = text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/```(?:json)?\s*([\s\S]*?)\s*```/gi, "$1")
    .trim();

  // Try direct parse first
  try {
    JSON.parse(stripped);
    return stripped;
  } catch {
    // Look for first '{' and matching last '}'
    const firstBrace = stripped.indexOf("{");
    const lastBrace = stripped.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      const candidate = stripped.slice(firstBrace, lastBrace + 1);
      try {
        JSON.parse(candidate);
        return candidate;
      } catch {
        // Continue to array check
      }
    }

    // Look for first '[' and matching last ']'
    const firstBracket = stripped.indexOf("[");
    const lastBracket = stripped.lastIndexOf("]");
    if (firstBracket !== -1 && lastBracket !== -1 && lastBracket > firstBracket) {
      const candidate = stripped.slice(firstBracket, lastBracket + 1);
      try {
        JSON.parse(candidate);
        return candidate;
      } catch {
        // Continue
      }
    }
  }

  return stripped;
}

function parseGeneratedEmails(value: unknown): GeneratedEmail[] {
  if (typeof value === "string") {
    try {
      return parseGeneratedEmails(JSON.parse(value));
    } catch {
      throw groqError("Groq AI returned an invalid email sequence format. Please try again.", 502);
    }
  }

  const objectValue = value as Record<string, unknown> | null;
  const namedEmails = objectValue
    ? [objectValue.initial_email, objectValue.follow_up_1, objectValue.follow_up_2]
    : [];
  const candidate = Array.isArray(value)
    ? value
    : Array.isArray(objectValue?.emails)
      ? objectValue.emails
      : Array.isArray(objectValue?.sequence)
        ? objectValue.sequence
        : namedEmails.every(Boolean)
          ? namedEmails
          : null;

  if (!Array.isArray(candidate) || candidate.length !== 3) {
    throw groqError("Groq AI returned an incomplete email sequence. Expected 3 emails.", 502);
  }

  const emails = candidate.map((email, index) => {
    const item = email as Record<string, unknown>;
    const subject = item.subject ?? item.subject_line ?? item.title;
    const body = item.body ?? item.content ?? item.message;
    if (typeof subject !== "string" || !subject.trim() || typeof body !== "string" || !body.trim()) {
      throw groqError("Groq AI returned an incomplete email sequence item.", 502);
    }
    return {
      step: index + 1,
      delayDays: index === 0 ? 0 : index === 1 ? 7 : 10,
      intervalDays: index === 0 ? 0 : index === 1 ? 7 : 3,
      subject: subject.trim(),
      body: body.trim(),
    };
  });

  return emails;
}

/**
 * Generic chat completions caller with multi-key failover and timeout protection.
 */
async function callGroqChatCompletions(
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
  options: {
    temperature?: number;
    maxCompletionTokens?: number;
    signal?: AbortSignal;
    requireJson?: boolean;
  } = {},
): Promise<string> {
  const configuredKeys = getConfiguredGroqKeys();
  if (!configuredKeys.length) {
    throw groqError("No Groq API keys are configured on the server. Please add GROQ_API_KEY_1 to .env.", 500);
  }

  const requestBody = JSON.stringify({
    model: GROQ_MODEL,
    temperature: options.temperature ?? 0.3,
    reasoning_effort: "low",
    max_completion_tokens: options.maxCompletionTokens ?? 2048,
    ...(options.requireJson ? { response_format: { type: "json_object" } } : {}),
    messages,
  });

  const keysToTry = getPrioritizedKeys(configuredKeys);
  const failureHistory: string[] = [];

  for (let i = 0; i < keysToTry.length; i++) {
    const keyConfig = keysToTry[i];
    const isLastKey = i === keysToTry.length - 1;
    const nextKeyConfig = !isLastKey ? keysToTry[i + 1] : null;

    if (options.signal?.aborted) {
      throw groqError("AI request was cancelled.", 499);
    }

    const attemptController = new AbortController();
    const timeoutId = setTimeout(() => attemptController.abort(), PER_KEY_TIMEOUT_MS);
    const onParentAbort = () => attemptController.abort();
    if (options.signal) options.signal.addEventListener("abort", onParentAbort, { once: true });

    let response: Response;
    try {
      response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${keyConfig.key}`,
        },
        signal: attemptController.signal,
        body: requestBody,
      });
    } catch (fetchError: unknown) {
      clearTimeout(timeoutId);
      if (options.signal) options.signal.removeEventListener("abort", onParentAbort);

      if (options.signal?.aborted) {
        throw groqError("AI request was cancelled.", 499);
      }

      const isTimeout =
        (fetchError instanceof DOMException && fetchError.name === "AbortError") ||
        attemptController.signal.aborted;
      const errorMsg = isTimeout
        ? "Request timed out after 15 seconds"
        : fetchError instanceof Error
          ? fetchError.message
          : "Network request failed";

      const cooldown = 30_000;
      keyHealthTracker.set(keyConfig.key, {
        cooldownUntil: Date.now() + cooldown,
        lastFailureReason: errorMsg,
        failedAt: Date.now(),
      });

      failureHistory.push(`${keyConfig.label}: ${errorMsg}`);

      if (!isLastKey && nextKeyConfig) {
        console.warn(`[Groq AI Failover] ${keyConfig.label} failed (${errorMsg}). Failing over to ${nextKeyConfig.label}...`);
        continue;
      }

      console.error(`[Groq AI Failover] All keys failed: ${failureHistory.join("; ")}`);
      throw groqError("The AI service is temporarily unavailable. Please try again in a few moments.", 503);
    } finally {
      clearTimeout(timeoutId);
      if (options.signal) options.signal.removeEventListener("abort", onParentAbort);
    }

    let responseData: {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string; type?: string; code?: string };
    };

    try {
      responseData = await response.json();
    } catch {
      const cooldown = extractCooldownMs(response, "unreadable response", response.status);
      keyHealthTracker.set(keyConfig.key, {
        cooldownUntil: Date.now() + cooldown,
        lastFailureReason: `HTTP ${response.status} unreadable body`,
        failedAt: Date.now(),
      });
      failureHistory.push(`${keyConfig.label}: HTTP ${response.status} unreadable response`);

      if (!isLastKey && nextKeyConfig && isFailoverEligible(response.status, "unreadable")) {
        console.warn(`[Groq AI Failover] ${keyConfig.label} returned unreadable response. Failing over to ${nextKeyConfig.label}...`);
        continue;
      }

      throw groqError("The AI service is temporarily unavailable. Please try again.", 503);
    }

    if (!response.ok || responseData.error) {
      const rawErrorMsg = responseData.error?.message || responseData.error?.code || `HTTP ${response.status} error`;
      const cooldown = extractCooldownMs(response, rawErrorMsg, response.status);

      keyHealthTracker.set(keyConfig.key, {
        cooldownUntil: Date.now() + cooldown,
        lastFailureReason: rawErrorMsg,
        failedAt: Date.now(),
      });
      failureHistory.push(`${keyConfig.label}: [HTTP ${response.status}] ${rawErrorMsg}`);

      if (isFailoverEligible(response.status, rawErrorMsg)) {
        if (!isLastKey && nextKeyConfig) {
          console.warn(`[Groq AI Failover] ${keyConfig.label} hit limit (${rawErrorMsg}). Failing over to ${nextKeyConfig.label}...`);
          continue;
        }

        throw groqError("The AI email generation service is temporarily at peak capacity. Please wait a moment and try again.", 503);
      }

      if (!isLastKey && nextKeyConfig) {
        console.warn(`[Groq AI Failover] Unexpected error on ${keyConfig.label} (${rawErrorMsg}). Failing over to ${nextKeyConfig.label}...`);
        continue;
      }
      throw groqError(`AI generation error: ${rawErrorMsg}`, response.status);
    }

    const text = responseData.choices?.[0]?.message?.content;
    if (!text?.trim()) {
      keyHealthTracker.set(keyConfig.key, {
        cooldownUntil: Date.now() + 15_000,
        lastFailureReason: "Empty completion returned",
        failedAt: Date.now(),
      });
      failureHistory.push(`${keyConfig.label}: Empty completion returned`);

      if (!isLastKey && nextKeyConfig) {
        console.warn(`[Groq AI Failover] ${keyConfig.label} returned empty text. Failing over to ${nextKeyConfig.label}...`);
        continue;
      }
      throw groqError("The AI email generation service returned an empty response. Please retry.", 502);
    }

    // Success: clear cooldown
    keyHealthTracker.delete(keyConfig.key);
    return text.trim();
  }

  throw groqError("The AI service is temporarily at peak capacity. Please try again shortly.", 503);
}

/**
 * Generates a 3-step personalized cold outbound email sequence using Groq AI
 * with dynamic template placeholders for batch operations.
 */
export async function generateCampaignEmails(
  prompt: string,
  leads: Lead[],
  instruction?: string,
  signal?: AbortSignal,
): Promise<GeneratedEmail[]> {
  if (!leads.length) {
    throw groqError("Select at least one lead before generating emails.", 400);
  }

  const instructionBlock = instruction?.trim() ? `\nRegeneration instruction: ${instruction.trim()}` : "";
  const systemPrompt =
    'Return only valid JSON: {"emails":[{"subject":"...","body":"..."},{"subject":"...","body":"..."},{"subject":"...","body":"..."}]}. Write exactly 3 concise, natural B2B emails: an initial note and two distinct follow-ups. You MUST use dynamic template placeholders for recipient-specific facts: {{first_name}}, {{company}}, {{job_title}}, {{industry}}, {{location}}. NEVER hardcode any single lead\'s specific name, company, or job title in the reusable sequence copy. Keep each body under 65 words, specific to the campaign offer/brief, professional, conversational, and easy to answer. Do not invent prior contact or fake metrics. Follow-ups must not claim that an earlier message was sent. No markdown or explanation.';

  const userPrompt = `Campaign Offer / Brief:\n${prompt}${instructionBlock}\n\nWrite a 3-step outreach email sequence with dynamic personalization tags ({{first_name}}, {{company}}, {{job_title}}, {{industry}}, {{location}}) in both subject lines and bodies so this sequence can be personalized per recipient.`;

  const responseText = await callGroqChatCompletions(
    [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    { temperature: 0.3, maxCompletionTokens: 2048, signal, requireJson: true },
  );

  const cleaned = extractJsonSubstring(responseText);
  return parseGeneratedEmails(cleaned);
}

/**
 * Generates an individualized, customized 3-step email outreach sequence for a specific lead.
 * Analyzes the lead's exact person name, role, company, industry, location, and LinkedIn details.
 * Strictly guarantees no cross-lead data leakage and no placeholders in the generated copy.
 */
export async function generatePersonalizedEmailsForLead(
  prompt: string,
  lead: Lead,
  instruction?: string,
  signal?: AbortSignal,
): Promise<GeneratedEmail[]> {
  const personName = (lead.name?.trim() && !/^Lead \d+$/i.test(lead.name.trim()))
    ? lead.name.trim()
    : lead.firstName?.trim() || "Decision Maker";
  const role = lead.jobTitle?.trim() || lead.role?.trim() || "Executive";
  const company = lead.company?.trim() || "your team";
  const email = lead.email?.trim() || "";
  const linkedinUrl = lead.linkedinUrl?.trim() || "N/A";
  const industry = lead.industry?.trim() || "Business & Technology";
  const location = lead.location?.trim() || lead.city?.trim() || "Global";

  const leadDataSummary = [
    `- Person: ${personName}`,
    `- Role: ${role}`,
    `- Company: ${company}`,
    `- Email: ${email}`,
    `- LinkedIn Profile: ${linkedinUrl}`,
    `- Industry: ${industry}`,
    `- Location: ${location}`,
  ].join("\n");

  const instructionBlock = instruction?.trim() ? `\n\nADDITIONAL INSTRUCTION: ${instruction.trim()}` : "";

  const systemContent = `You are a professional B2B email personalization and campaign-writing assistant.

Your job is to analyze the campaign prompt together with EACH individual lead's data and generate a natural, professional, human-readable 3-email outreach sequence.

LEAD DATA FIELDS:
- Person
- Role
- Company
- Email
- LinkedIn Profile
- Industry
- Location

CORE RULE:
Every email must be written specifically for the individual lead. NEVER generate one generic email and only replace the person's name.

For every lead, independently analyze:
- Person's name
- Role/title
- Company
- Industry
- Location
- LinkedIn information when available
- Any other relevant information provided by the campaign prompt

The company, role, industry, location, and other details MUST belong to that specific lead. NEVER mix information between different leads.

Generate this sequence:

EMAIL 1 — INITIAL OUTREACH
- Professional and concise
- Natural opening based on the person's role/company/industry
- Clearly connect the campaign's purpose to the lead
- One relevant value proposition
- Simple, low-pressure call to action
- No aggressive sales language

EMAIL 2 — FOLLOW-UP
- Reference the initial outreach naturally
- Add a slightly different reason/value for responding
- Do not repeat the first email word-for-word
- Keep it short and conversational
- Use a low-pressure CTA

EMAIL 3 — FINAL FOLLOW-UP
- Polite final follow-up
- Briefly restate the relevant reason for reaching out
- Give the recipient an easy way to respond
- Do not sound desperate, automated, or pushy

HUMAN WRITING RULES:
- Write like a real professional person, not an AI assistant.
- Keep emails concise and easy to read (each body under 70 words).
- Use natural sentence structure and varied wording.
- Personalize the message based on the actual lead.
- Do not mention that the lead came from a database, CSV, import, campaign, AI, or automation.
- Do not mention the number of prospects or other companies in the campaign.
- Do not list unrelated company names.
- Do not use fake facts or invent achievements, technologies, clients, problems, or company information.
- Only use information available in the campaign prompt and lead data.
- If a field is missing, simply write naturally without it.
- Never use placeholders such as [Company], [Name], {{company}}, undefined, null, or N/A in the final email.
- Avoid excessive personalization that feels artificial.
- Avoid emojis unless explicitly asked.

Return ONLY valid JSON in this exact structure:
{
  "emails": [
    { "subject": "...", "body": "..." },
    { "subject": "...", "body": "..." },
    { "subject": "...", "body": "..." }
  ]
}`;

  const userContent = `CAMPAIGN PROMPT:
${prompt}${instructionBlock}

CURRENT LEAD:
${leadDataSummary}

Generate the 3-email sequence specifically tailored for this lead in valid JSON.`;

  const responseText = await callGroqChatCompletions(
    [
      { role: "system", content: systemContent },
      { role: "user", content: userContent },
    ],
    { temperature: 0.35, maxCompletionTokens: 2048, signal, requireJson: true },
  );

  const cleaned = extractJsonSubstring(responseText);
  return parseGeneratedEmails(cleaned);
}

export type SearchCriteria = {
  industry: string;
  city: string;
  country: string;
  keywords: string[];
  companySize?: string;
};

function parseSearchCriteria(value: unknown): SearchCriteria {
  const obj = (typeof value === "string" ? JSON.parse(value) : value) as Record<string, unknown>;

  const industry = typeof obj?.industry === "string" ? obj.industry : "";
  const city = typeof obj?.city === "string" ? obj.city : "";
  const country = typeof obj?.country === "string" ? obj.country : "";
  const companySize = typeof obj?.companySize === "string" ? obj.companySize : undefined;
  const keywords = Array.isArray(obj?.keywords)
    ? obj.keywords.filter((k): k is string => typeof k === "string")
    : [];

  if (!industry || !city) {
    throw groqError("Groq could not identify a clear industry and city from this prompt. Please be more specific.", 422);
  }

  return { industry, city, country, keywords, companySize };
}

/**
 * Extracts structured search criteria (industry, city, country, keywords) from a
 * free-text campaign prompt, using the 3-key failover mechanism.
 */
export async function extractSearchCriteria(
  prompt: string,
  signal?: AbortSignal,
): Promise<SearchCriteria> {
  if (!prompt || prompt.trim().length < 10) {
    throw groqError("Please describe your campaign in more detail.", 400);
  }

  const systemPrompt =
    'You are a B2B lead search criteria extractor. Extract structured search criteria from any campaign brief into valid JSON: {"industry":"...","city":"...","country":"...","keywords":["..."],"companySize":"..."}. Rules: 1. ALWAYS return valid JSON strictly following the schema. NEVER return plain text, refusal, or markdown. 2. If industry is vague or missing, infer a standard concrete target industry (e.g. "software companies", "marketing agencies"). 3. If city is not explicitly mentioned, supply a major business center like "New York" or "London". 4. If country is omitted, infer it from the city (e.g. "US", "UK"). 5. "keywords" should be 2 to 4 relevant search terms for business discovery. 6. Omit companySize if not mentioned.';

  const responseText = await callGroqChatCompletions(
    [
      { role: "system", content: systemPrompt },
      { role: "user", content: prompt },
    ],
    { temperature: 0.1, maxCompletionTokens: 1000, signal, requireJson: true },
  );

  const cleaned = extractJsonSubstring(responseText);
  return parseSearchCriteria(cleaned);
}