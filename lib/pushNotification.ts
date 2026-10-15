import webpush from "web-push";
import { db } from "@/lib/db";

const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY || "";
const vapidSubject = process.env.VAPID_SUBJECT || "mailto:support@leadlens.ai";

if (vapidPublicKey && vapidPrivateKey) {
  try {
    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  } catch (err) {
    console.error("[web-push] Error configuring VAPID details:", err);
  }
}

export interface SendPushNotificationParams {
  userId: string;
  title: string;
  body: string;
  url: string; // The deep-link URL (e.g. Gmail thread URL)
  tag?: string;
  data?: Record<string, unknown>;
}

export async function sendPushNotificationToUser({
  userId,
  title,
  body,
  url,
  tag,
  data = {},
}: SendPushNotificationParams) {
  if (!vapidPublicKey || !vapidPrivateKey) {
    console.warn("[web-push] VAPID keys not configured. Skipping push notification.");
    return { sent: 0, failed: 0 };
  }

  const subscriptions = await db.pushSubscription.findMany({
    where: { userId },
  });

  if (subscriptions.length === 0) {
    console.log(`[web-push] No active push subscriptions found for user ${userId}`);
    return { sent: 0, failed: 0 };
  }

  const payload = JSON.stringify({
    title,
    body,
    icon: "/leadlens-official-logo.png",
    badge: "/leadlens-official-logo.png",
    url,
    tag: tag || "email-open",
    data: {
      url,
      ...data,
    },
  });

  let sentCount = 0;
  let failedCount = 0;

  for (const sub of subscriptions) {
    const pushConfig = {
      endpoint: sub.endpoint,
      keys: {
        p256dh: sub.p256dh,
        auth: sub.auth,
      },
    };

    try {
      await webpush.sendNotification(pushConfig, payload, {
        TTL: 60 * 60 * 24, // 24 hours
        urgency: "high",
      });
      sentCount++;
    } catch (err: unknown) {
      failedCount++;
      const statusCode = (err as { statusCode?: number }).statusCode;
      console.warn(`[web-push] Failed to send push to subscription ${sub.id}:`, statusCode || err);

      // If subscription expired or unsubscribed, remove from DB
      if (statusCode === 404 || statusCode === 410) {
        await db.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
      }
    }
  }

  console.log(`[web-push] Push notification sent for user ${userId}. Sent: ${sentCount}, Failed: ${failedCount}`);
  return { sent: sentCount, failed: failedCount };
}
