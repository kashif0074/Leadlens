import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/auth";
import { db } from "@/lib/db";
import { generateCampaignEmails, generatePersonalizedEmailsForLead } from "@/lib/grok";
import { personalizeEmailBody, personalizeText } from "@/lib/campaigns";
import { generateHumanPersonalizedSequence } from "@/lib/emailVariations";
import type { Campaign, Lead } from "@/types";

export const runtime = "nodejs";

type RequestBody = {
  prompt?: string;
  name?: string;
  selectedLeadIds?: string[];
  selectedLeads?: Lead[];
  campaignId?: string;
  instruction?: string;
  currentSequence?: Campaign["sequence"];
  preview?: boolean;
};

function errorResponse(error: unknown) {
  const status =
    typeof error === "object" && error && "status" in error && typeof error.status === "number"
      ? error.status
      : 500;
  const message = error instanceof Error ? error.message : "Campaign generation failed.";
  return NextResponse.json({ error: message }, { status });
}

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized. Please sign in to create campaigns." }, { status: 401 });
  }

  let body: RequestBody;
  try {
    body = (await request.json()) as RequestBody;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const prompt = body.prompt?.trim();
  const submittedLeads = Array.isArray(body.selectedLeads) ? body.selectedLeads : [];
  const requestedLeadIds = Array.isArray(body.selectedLeadIds)
    ? body.selectedLeadIds
    : submittedLeads.map((lead) => lead.id);
  const leadById = new Map(submittedLeads.map((lead) => [lead.id, lead]));
  const selectedLeads = requestedLeadIds.map((id) => leadById.get(id)).filter((lead): lead is Lead => Boolean(lead));
  const selectedLeadIds = requestedLeadIds;

  if (!prompt || prompt.length < 10) {
    return NextResponse.json(
      { error: "Please describe your campaign offer in more detail (at least 10 characters)." },
      { status: 400 },
    );
  }
  if (!selectedLeads.length) {
    return NextResponse.json({ error: "Select at least one lead before generating emails." }, { status: 400 });
  }
  if (new Set(selectedLeadIds).size !== selectedLeadIds.length || selectedLeads.length !== selectedLeadIds.length) {
    return NextResponse.json({ error: "Selected lead IDs must be unique and match the submitted leads." }, { status: 400 });
  }

  const abortController = new AbortController();
  const timeout = setTimeout(() => abortController.abort(), 50_000);

  try {
    const current = body.currentSequence ?? [];
    let sequence: Campaign["sequence"] = [];

    // If regeneration instruction provided or sequence is empty, attempt AI generation with fallback
    if (body.instruction || !current.length) {
      try {
        const generated = await generateCampaignEmails(prompt, selectedLeads, body.instruction, abortController.signal);
        sequence = generated.map((email, index) => {
          const existing = current[index];
          return existing?.manuallyEdited && !body.instruction?.toLowerCase().includes("replace manually")
            ? existing
            : { ...email, manuallyEdited: false };
        });
      } catch (aiError) {
        console.warn("[API /api/campaigns/generate] AI generation error, using fallback sequence:", aiError);
        sequence = current.length === 3 ? current : [
          {
            step: 1,
            delayDays: 0,
            intervalDays: 0,
            subject: "Quick question regarding {{company}}",
            body: `Hi {{first_name}},\n\nI'm reaching out about ${prompt} given your role as {{job_title}} at {{company}} in {{industry}}. Would a brief conversation be useful?\n\nRegards,`,
            manuallyEdited: false,
          },
          {
            step: 2,
            delayDays: 7,
            intervalDays: 7,
            subject: "One more thought for {{company}}",
            body: `Hi {{first_name}},\n\nFollowing up on my previous note. If this is relevant to your work at {{company}}, would you be open to a short conversation?\n\nRegards,`,
            manuallyEdited: false,
          },
          {
            step: 3,
            delayDays: 10,
            intervalDays: 3,
            subject: "Should I close the loop for {{company}}?",
            body: `Hi {{first_name}},\n\nIs ${prompt} currently a priority for your team at {{company}}? If not, no problem at all.\n\nRegards,`,
            manuallyEdited: false,
          },
        ];
      }
    } else {
      sequence = current;
    }

    // Build personalized emails for each lead individually
    const personalizedEmails: Record<string, { step: number; delayDays: number; intervalDays?: number; subject: string; body: string; manuallyEdited?: boolean }[]> = {};

    // Attempt AI personalization per lead for all leads concurrently with timeout
    const leadPersonalizationPromises = selectedLeads.map(async (lead) => {
      try {
        const leadEmails = await generatePersonalizedEmailsForLead(prompt, lead, body.instruction, abortController.signal);
        if (Array.isArray(leadEmails) && leadEmails.length === 3) {
          return {
            leadId: lead.id,
            emails: leadEmails.map((email, idx) => ({
              step: email.step || idx + 1,
              delayDays: email.delayDays ?? (idx === 0 ? 0 : idx === 1 ? 7 : 10),
              intervalDays: email.intervalDays ?? (idx === 0 ? 0 : idx === 1 ? 7 : 3),
              subject: email.subject.trim(),
              body: email.body.trim(),
              manuallyEdited: false,
            })),
          };
        }
      } catch (leadAiError) {
        console.warn(`[API /api/campaigns/generate] Per-lead AI generation skipped for ${lead.id}:`, leadAiError);
      }
      return null;
    });

    const settledResults = await Promise.allSettled(leadPersonalizationPromises);
    const perLeadGeneratedMap = new Map<string, typeof sequence>();
    for (const res of settledResults) {
      if (res.status === "fulfilled" && res.value) {
        perLeadGeneratedMap.set(res.value.leadId, res.value.emails);
      }
    }

    for (let i = 0; i < selectedLeads.length; i++) {
      const lead = selectedLeads[i];
      const specificAiEmails = perLeadGeneratedMap.get(lead.id);
      if (specificAiEmails && specificAiEmails.length === 3) {
        personalizedEmails[lead.id] = specificAiEmails;
      } else if (sequence.length === 3 && sequence.some((s) => s.manuallyEdited)) {
        // Respect manually edited sequence templates
        personalizedEmails[lead.id] = sequence.map((email) => ({
          step: email.step,
          delayDays: email.delayDays,
          intervalDays: email.intervalDays,
          subject: personalizeText(email.subject, lead),
          body: personalizeEmailBody(email.body, lead),
          manuallyEdited: email.manuallyEdited ?? false,
        }));
      } else {
        // High quality human-written email format variation tailored per lead
        const senderName = session.user.name || "LeadLens";
        personalizedEmails[lead.id] = generateHumanPersonalizedSequence(lead, i, senderName);
      }
    }

    const name = body.name?.trim() || prompt.replace(/\s+/g, " ").slice(0, 48);

    const data = {
      name,
      prompt,
      selectedLeadIds,
      selectedLeads: selectedLeads as unknown as object,
      emails: sequence as unknown as object,
      personalizedEmails: personalizedEmails as unknown as object,
      userId: session.user.id,
    };

    if (body.preview) {
      return NextResponse.json({
        campaign: {
          id: body.campaignId,
          name,
          prompt,
          selectedLeadIds,
          selectedLeads,
          sequence,
          personalizedEmails,
        },
      });
    }

    if (body.campaignId) {
      const existing = await db.campaign.findUnique({
        where: { id: body.campaignId },
        select: { id: true, userId: true },
      });
      if (!existing) {
        return NextResponse.json({ error: "Campaign not found." }, { status: 404 });
      }
      if (existing.userId !== session.user.id) {
        return NextResponse.json({ error: "Forbidden. You do not own this campaign." }, { status: 403 });
      }
    }

    const campaign = body.campaignId
      ? await db.campaign.update({
          where: { id: body.campaignId },
          data,
        })
      : await db.campaign.create({ data });

    return NextResponse.json({
      campaign: {
        ...campaign,
        prompt,
        sequence,
        personalizedEmails,
      },
    });
  } catch (error) {
    console.error("[API /api/campaigns/generate] Generation error:", error);
    return errorResponse(error);
  } finally {
    clearTimeout(timeout);
  }
}

export async function PATCH(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized. Please sign in." }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      campaignId?: string;
      sequence?: Campaign["sequence"];
      personalizedEmails?: Campaign["personalizedEmails"];
      selectedLeadIds?: string[];
      connectedEmail?: string;
      provider?: string;
      status?: string;
    };

    if (!body.campaignId) {
      return NextResponse.json({ error: "A campaign ID is required." }, { status: 400 });
    }

    if (body.sequence && (!Array.isArray(body.sequence) || body.sequence.length !== 3)) {
      return NextResponse.json({ error: "Email sequence must contain three emails." }, { status: 400 });
    }

    const existing = await db.campaign.findUnique({
      where: { id: body.campaignId },
      select: { id: true, userId: true, selectedLeads: true },
    });

    if (!existing) {
      return NextResponse.json({ error: "Campaign not found." }, { status: 404 });
    }

    if (existing.userId !== session.user.id) {
      return NextResponse.json({ error: "Forbidden. You do not have access to this campaign." }, { status: 403 });
    }

    let resolvedPersonalized = body.personalizedEmails;
    if (body.sequence && !resolvedPersonalized) {
      const storedLeads = (Array.isArray(existing.selectedLeads) ? existing.selectedLeads : []) as Lead[];
      if (storedLeads.length > 0) {
        const recomputed: Record<string, { step: number; delayDays: number; intervalDays?: number; subject: string; body: string; manuallyEdited?: boolean }[]> = {};
        for (const lead of storedLeads) {
          if (lead && lead.id) {
            recomputed[lead.id] = body.sequence.map((email) => ({
              step: email.step,
              delayDays: email.delayDays,
              intervalDays: email.intervalDays,
              subject: personalizeText(email.subject, lead),
              body: personalizeEmailBody(email.body, lead),
              manuallyEdited: email.manuallyEdited ?? false,
            }));
          }
        }
        resolvedPersonalized = recomputed;
      }
    }

    const campaign = await db.campaign.update({
      where: { id: body.campaignId },
      data: {
        ...(body.sequence ? { emails: body.sequence as unknown as object } : {}),
        ...(resolvedPersonalized ? { personalizedEmails: resolvedPersonalized as unknown as object } : {}),
        ...(body.selectedLeadIds ? { selectedLeadIds: body.selectedLeadIds } : {}),
        ...(body.connectedEmail !== undefined ? { connectedEmail: body.connectedEmail } : {}),
        ...(body.provider !== undefined ? { provider: body.provider } : {}),
        ...(body.status ? { status: body.status } : {}),
        userId: session.user.id,
      },
    });

    return NextResponse.json({ campaign });
  } catch (error) {
    console.error("[API /api/campaigns/generate PATCH] Update error:", error);
    return errorResponse(error);
  }
}