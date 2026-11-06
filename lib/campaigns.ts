import type { Campaign, Lead } from "../types";

type StoredCampaign = {
  id: string;
  userId?: string | null;
  name: string;
  prompt: string;
  status: string;
  selectedLeadIds: unknown;
  selectedLeads: unknown;
  emails: unknown;
  personalizedEmails?: unknown;
  connectedEmail?: string | null;
  provider?: string | null;
  sentCount?: number;
  failedCount?: number;
  startedAt?: Date | null;
};

function asLeadArray(value: unknown): Lead[] {
  return Array.isArray(value) ? (value as Lead[]) : [];
}

function asIdArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function asSequence(value: unknown): Campaign["sequence"] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is Campaign["sequence"][number] =>
      Boolean(item) &&
      typeof item === "object" &&
      typeof (item as { subject?: unknown }).subject === "string" &&
      typeof (item as { body?: unknown }).body === "string",
  );
}

function asStatus(status: string): Campaign["status"] {
  if (status === "Live") return "Live";
  if (status === "Partially sent") return "Partially sent";
  if (status === "Failed") return "Failed";
  if (status === "Ready") return "Ready";
  return "Draft saved";
}

export function mapStoredCampaign(campaign: StoredCampaign): Campaign {
  const selectedLeads = asLeadArray(campaign.selectedLeads);
  const selectedLeadIds = asIdArray(campaign.selectedLeadIds);
  const ids = selectedLeadIds.length ? selectedLeadIds : selectedLeads.map((lead) => lead.id);

  return {
    id: campaign.id,
    userId: campaign.userId,
    name: campaign.name,
    brief: campaign.prompt,
    prompt: campaign.prompt,
    selectedLeadIds: ids,
    selectedLeads,
    connectedEmail: campaign.connectedEmail,
    provider: campaign.provider,
    status: asStatus(campaign.status),
    startedAt: campaign.startedAt?.toISOString() ?? null,
    leadsCount: ids.length || selectedLeads.length,
    sentCount: campaign.sentCount ?? 0,
    failedCount: campaign.failedCount ?? 0,
    replyRate: 0,
    personalizedEmails:
      campaign.personalizedEmails && typeof campaign.personalizedEmails === "object"
        ? (campaign.personalizedEmails as Campaign["personalizedEmails"])
        : undefined,
    sequence: asSequence(campaign.emails),
  };
}

export function workspaceStorageKey(userId: string) {
  return `leadlens-workspace-context:${userId}`;
}

export function settingsStorageKey(userId: string) {
  return `leadlens-settings:${userId}`;
}

export function personalizeText(template: string, lead: Partial<Lead>, senderName = "LeadLens"): string {
  if (!template) return "";

  const firstName =
    (typeof lead.firstName === "string" && lead.firstName.trim()) ||
    (typeof lead.name === "string" && lead.name.trim() && !/^Lead \d+$/i.test(lead.name.trim())
      ? lead.name.trim().split(/\s+/)[0]
      : "") ||
    "there";

  const lastName =
    (typeof lead.lastName === "string" && lead.lastName.trim()) ||
    (typeof lead.name === "string" && lead.name.trim() && !/^Lead \d+$/i.test(lead.name.trim())
      ? lead.name.trim().split(/\s+/).slice(1).join(" ")
      : "") ||
    "";

  const fullName =
    (typeof lead.name === "string" && lead.name.trim() && !/^Lead \d+$/i.test(lead.name.trim()))
      ? lead.name.trim()
      : firstName !== "there"
        ? (lastName ? `${firstName} ${lastName}` : firstName)
        : "there";

  const company = lead.company?.trim() || "your team";
  const jobTitle = lead.jobTitle?.trim() || lead.role?.trim() || "Executive";
  const role = lead.role?.trim() || lead.jobTitle?.trim() || "Executive";
  const functionArea = lead.function?.trim() || role;
  const industry = lead.industry?.trim() || "your industry";
  const location = lead.location?.trim() || lead.city?.trim() || "your area";
  const city = lead.city?.trim() || (location.includes(",") ? location.split(",")[0].trim() : location);
  const state = lead.state?.trim() || "";
  const country = lead.country?.trim() || (location.includes(",") ? location.split(",").slice(1).join(", ").trim() : "");
  const companySize = lead.companySize?.trim() || "";
  const matchReason = lead.matchReason?.trim() || "";
  const linkedinUrl = lead.linkedinUrl?.trim() || "";
  const email = lead.email?.trim() || "";
  const domain = lead.domain?.trim() || (email.includes("@") ? email.split("@")[1] : "");

  let result = template
    // Double braces {{tag}}
    .replace(/\{\{\s*first_?name\s*\}\}/gi, firstName)
    .replace(/\{\{\s*last_?name\s*\}\}/gi, lastName)
    .replace(/\{\{\s*name\s*\}\}/gi, fullName)
    .replace(/\{\{\s*full_?name\s*\}\}/gi, fullName)
    .replace(/\{\{\s*company\s*\}\}/gi, company)
    .replace(/\{\{\s*company_?name\s*\}\}/gi, company)
    .replace(/\{\{\s*org(?:anization)?\s*\}\}/gi, company)
    .replace(/\{\{\s*job_?title\s*\}\}/gi, jobTitle)
    .replace(/\{\{\s*title\s*\}\}/gi, jobTitle)
    .replace(/\{\{\s*role\s*\}\}/gi, role)
    .replace(/\{\{\s*function\s*\}\}/gi, functionArea)
    .replace(/\{\{\s*seniority\s*\}\}/gi, role)
    .replace(/\{\{\s*industry\s*\}\}/gi, industry)
    .replace(/\{\{\s*sector\s*\}\}/gi, industry)
    .replace(/\{\{\s*location\s*\}\}/gi, location)
    .replace(/\{\{\s*city\s*\}\}/gi, city)
    .replace(/\{\{\s*state\s*\}\}/gi, state)
    .replace(/\{\{\s*country\s*\}\}/gi, country)
    .replace(/\{\{\s*company_?size\s*\}\}/gi, companySize)
    .replace(/\{\{\s*match_?reason\s*\}\}/gi, matchReason)
    .replace(/\{\{\s*linkedin(?:_?(?:url|profile))?\s*\}\}/gi, linkedinUrl)
    .replace(/\{\{\s*email\s*\}\}/gi, email)
    .replace(/\{\{\s*domain\s*\}\}/gi, domain)
    .replace(/\{\{\s*sender_?name\s*\}\}/gi, senderName)

    // Single braces {tag}
    .replace(/\{\s*first_?name\s*\}/gi, firstName)
    .replace(/\{\s*last_?name\s*\}/gi, lastName)
    .replace(/\{\s*name\s*\}/gi, fullName)
    .replace(/\{\s*full_?name\s*\}/gi, fullName)
    .replace(/\{\s*company\s*\}/gi, company)
    .replace(/\{\s*company_?name\s*\}/gi, company)
    .replace(/\{\s*job_?title\s*\}/gi, jobTitle)
    .replace(/\{\s*title\s*\}/gi, jobTitle)
    .replace(/\{\s*role\s*\}/gi, role)
    .replace(/\{\s*industry\s*\}/gi, industry)
    .replace(/\{\s*location\s*\}/gi, location)
    .replace(/\{\s*city\s*\}/gi, city)
    .replace(/\{\s*sender_?name\s*\}/gi, senderName)

    // Square brackets [tag]
    .replace(/\[\s*first_?name\s*\]/gi, firstName)
    .replace(/\[\s*last_?name\s*\]/gi, lastName)
    .replace(/\[\s*name\s*\]/gi, fullName)
    .replace(/\[\s*full_?name\s*\]/gi, fullName)
    .replace(/\[\s*company\s*\]/gi, company)
    .replace(/\[\s*company_?name\s*\]/gi, company)
    .replace(/\[\s*job_?title\s*\]/gi, jobTitle)
    .replace(/\[\s*title\s*\]/gi, jobTitle)
    .replace(/\[\s*role\s*\]/gi, role)
    .replace(/\[\s*industry\s*\]/gi, industry)
    .replace(/\[\s*location\s*\]/gi, location)
    .replace(/\[\s*(?:Your\s+Name|Sender\s*Name)\s*\]/gi, senderName)
    .replace(/\[\s*Your\s+Company\s*\]/gi, "our team");

  // Clean up any remaining unresolved {{tags}}
  result = result.replace(/\{\{\s*[a-zA-Z0-9_-]+\s*\}\}/g, "");

  return result.trim();
}

export function personalizeEmailBody(template: string, lead: Partial<Lead>, senderName = "LeadLens"): string {
  const firstName =
    (typeof lead.firstName === "string" && lead.firstName.trim()) ||
    (typeof lead.name === "string" && lead.name.trim() && !/^Lead \d+$/i.test(lead.name.trim())
      ? lead.name.trim().split(/\s+/)[0]
      : "") ||
    "there";

  const body = personalizeText(template, lead, senderName);
  const greeting = /^\s*(?:hi|hello|dear|hey)\s+[^,\n]+[,!]?[ \t]*\n*/i;

  if (greeting.test(body)) {
    return body.replace(greeting, `Hi ${firstName},\n\n`).trim();
  }

  return `Hi ${firstName},\n\n${body}`.trim();
}
