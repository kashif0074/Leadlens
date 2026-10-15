import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { TRANSPARENT_PIXEL, BOT_UA_PATTERNS } from "@/lib/constants";
import { sendPushNotificationToUser } from "@/lib/pushNotification";
import type { Lead } from "@/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ trackingId: string }> }
) {
  const { trackingId } = await context.params;

  // Process open asynchronously without delaying pixel response
  void handleOpenTracking(req, trackingId).catch((err) => {
    console.error("[track/open] Error handling open event:", err);
  });

  return new Response(TRANSPARENT_PIXEL, {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Content-Length": String(TRANSPARENT_PIXEL.length),
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
      Pragma: "no-cache",
      Expires: "0",
    },
  });
}

async function handleOpenTracking(req: NextRequest, trackingId: string) {
  if (!trackingId) return;

  // 1. Find delivery record
  const delivery = await db.emailDelivery.findUnique({
    where: { id: trackingId },
    include: {
      campaign: {
        select: {
          id: true,
          userId: true,
          name: true,
          emailAccountId: true,
          connectedEmail: true,
          selectedLeads: true,
        },
      },
    },
  });

  if (!delivery || !delivery.campaign?.userId) {
    return;
  }

  const userId = delivery.campaign.userId;

  // 2. Extract client metadata
  const userAgent = req.headers.get("user-agent") ?? "";
  const ipAddress =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.headers.get("x-real-ip") ??
    null;

  // 3. Bot detection
  const isBot = BOT_UA_PATTERNS.some((pattern) => pattern.test(userAgent));

  // 4. Check if first open
  const existingOpensCount = await db.emailOpen.count({
    where: { deliveryId: delivery.id, isBot: false },
  });
  const isFirstOpen = existingOpensCount === 0;

  // 5. Save open record in database
  const openRecord = await db.emailOpen.create({
    data: {
      deliveryId: delivery.id,
      ipAddress,
      userAgent,
      isFirstOpen,
      isBot,
    },
  });

  // Skip notifications for automated bot proxies or pre-fetch scanners
  if (isBot) {
    return;
  }

  // Only notify on first open to avoid repeated spam on the same email
  if (!isFirstOpen) {
    return;
  }

  // 6. Resolve recipient name & company
  let recipientName = "";
  let companyName = "";

  const leads = (Array.isArray(delivery.campaign.selectedLeads)
    ? delivery.campaign.selectedLeads
    : []) as unknown as Lead[];

  const matchedLead =
    leads.find((l) => l.id === delivery.leadId || l.email?.toLowerCase() === delivery.recipient.toLowerCase()) ||
    (await db.lead.findUnique({ where: { id: delivery.leadId } }));

  if (matchedLead) {
    recipientName = matchedLead.name || matchedLead.firstName || "";
    companyName = matchedLead.company || "";
  }

  if (!recipientName) {
    const rawEmailName = delivery.recipient.split("@")[0];
    recipientName = rawEmailName.replace(/[._-]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }

  // 7. Determine deep-link URL into Gmail
  // If we have a gmailThreadId or messageId, link straight to that thread in Gmail
  // Both mobile Chrome/Safari and desktop redirect https://mail.google.com/mail/u/0/#all/<threadId>
  // directly into the Gmail app or Gmail web view showing the exact sent email.
  const targetId = delivery.gmailThreadId || delivery.messageId;
  const gmailUrl = targetId
    ? `https://mail.google.com/mail/u/0/#all/${encodeURIComponent(targetId)}`
    : `https://mail.google.com/mail/u/0/#search/${encodeURIComponent(delivery.recipient)}`;

  const companyStr = companyName ? ` (${companyName})` : "";
  const pushTitle = `🔔 ${recipientName}${companyStr} opened your email`;
  const pushBody = `"${delivery.subject}" • Tap to view sent email in Gmail`;

  try {
    console.log(`[track/open] Sending push notification for delivery ${delivery.id} to user ${userId}`);
    const result = await sendPushNotificationToUser({
      userId,
      title: pushTitle,
      body: pushBody,
      url: gmailUrl,
      tag: `email-open-${delivery.id}`,
      data: {
        deliveryId: delivery.id,
        recipient: delivery.recipient,
        gmailThreadId: delivery.gmailThreadId,
      },
    });

    await db.emailOpen.update({
      where: { id: openRecord.id },
      data: { alertSent: result.sent > 0 },
    });
    console.log(`[track/open] Push notification completed. Sent: ${result.sent}, Failed: ${result.failed}`);
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error("[track/open] Failed to send push notification:", errorMsg);
    await db.emailOpen.update({
      where: { id: openRecord.id },
      data: { alertSent: false, alertError: errorMsg },
    });
  }
}

