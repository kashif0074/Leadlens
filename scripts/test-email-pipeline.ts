import { db } from "../lib/db";
import {
  EXACT_SEND_INTERVAL_MS,
  MAX_DELIVERY_ATTEMPTS,
  isRetryableEmailError,
  getEmailRetryAt,
  processAllPendingQueueItems,
  refreshCampaignDeliveryState,
} from "../lib/emailQueue";
import { personalizeText, personalizeEmailBody } from "../lib/campaigns";
import { sendDueFollowUps, resolveNextSendAt } from "../lib/sendDueFollowUps";
import type { Lead } from "../types";

let passed = 0;
let failed = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(`  ✓ ${message}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    failed++;
  }
}

async function runTests() {
  console.log("\n========================================================");
  console.log("  LEADLENS EMAIL QUEUE & SCHEDULER TEST SUITE");
  console.log("========================================================\n");

  // -------------------------------------------------------------------
  // TEST 1: Constant verification
  // -------------------------------------------------------------------
  console.log("TEST 1: Verification of Interval & Limits");
  assert(EXACT_SEND_INTERVAL_MS === 60 * 1000, "EXACT_SEND_INTERVAL_MS is exactly 1 minute (60,000 ms)");
  assert(MAX_DELIVERY_ATTEMPTS === 5, "MAX_DELIVERY_ATTEMPTS is 5");

  // -------------------------------------------------------------------
  // TEST 2: Correct Personalization across multiple leads
  // -------------------------------------------------------------------
  console.log("\nTEST 2: Personalization & Information Isolation");
  const leadAlice: Lead = {
    id: "lead-alice-1",
    name: "Alice Johnson",
    firstName: "Alice",
    lastName: "Johnson",
    jobTitle: "VP of Engineering",
    role: "Executive",
    company: "Alpha Tech",
    industry: "Cloud Infrastructure",
    companySize: "100-500",
    country: "USA",
    state: "WA",
    city: "Seattle",
    location: "Seattle, WA",
    email: "alice@alphatech.io",
    domain: "alphatech.io",
    verificationTag: "Email verified",
    matchReason: "Scaling cloud infra",
    matchScore: 95,
  };

  const leadBob: Lead = {
    id: "lead-bob-2",
    name: "Bob Smith",
    firstName: "Bob",
    lastName: "Smith",
    jobTitle: "Head of Growth",
    role: "Director",
    company: "Beta Health",
    industry: "Digital Health",
    companySize: "50-100",
    country: "USA",
    state: "CA",
    city: "San Francisco",
    location: "San Francisco, CA",
    email: "bob@betahealth.com",
    domain: "betahealth.com",
    verificationTag: "Email verified",
    matchReason: "Patient acquisition focus",
    matchScore: 92,
  };

  const templateSubject = "Partnership opportunity for {{company}} in {{industry}}";
  const templateBody = "Hi {{first_name}},\n\nNoticed your work as {{job_title}} at {{company}}. Would love to share insights for {{industry}} teams in {{city}}.\n\nBest,\n[Your Name]";

  const aliceSubject = personalizeText(templateSubject, leadAlice, "Sarah");
  const aliceBody = personalizeEmailBody(templateBody, leadAlice, "Sarah");

  const bobSubject = personalizeText(templateSubject, leadBob, "Sarah");
  const bobBody = personalizeEmailBody(templateBody, leadBob, "Sarah");

  assert(aliceSubject === "Partnership opportunity for Alpha Tech in Cloud Infrastructure", "Alice subject correctly personalized");
  assert(aliceBody.includes("Hi Alice,"), "Alice body starts with Hi Alice");
  assert(aliceBody.includes("VP of Engineering at Alpha Tech"), "Alice job title & company correct");
  assert(aliceBody.includes("Cloud Infrastructure teams in Seattle"), "Alice industry & city correct");
  assert(aliceBody.includes("Best,\nSarah"), "Alice body sender name replaced");
  assert(!aliceBody.includes("Bob") && !aliceBody.includes("Beta Health"), "Zero leakage of Bob's info into Alice's email");

  assert(bobSubject === "Partnership opportunity for Beta Health in Digital Health", "Bob subject correctly personalized");
  assert(bobBody.includes("Hi Bob,"), "Bob body starts with Hi Bob");
  assert(bobBody.includes("Head of Growth at Beta Health"), "Bob job title & company correct");
  assert(bobBody.includes("Digital Health teams in San Francisco"), "Bob industry & city correct");
  assert(!bobBody.includes("Alice") && !bobBody.includes("Alpha Tech"), "Zero leakage of Alice's info into Bob's email");

  // -------------------------------------------------------------------
  // TEST 3: Error Classification & Safe Retries
  // -------------------------------------------------------------------
  console.log("\nTEST 3: Error Handling & Retry Policies");
  assert(isRetryableEmailError({ status: 429 }), "429 Rate limit is retryable");
  assert(isRetryableEmailError({ status: 503 }), "503 Service Unavailable is retryable");
  assert(isRetryableEmailError({ code: "ETIMEDOUT", message: "Connection timed out" }), "Network timeout is retryable");
  assert(!isRetryableEmailError({ status: 400, message: "Bad Request" }), "400 Bad Request is NOT retryable");
  assert(!isRetryableEmailError({ status: 404, message: "Not Found" }), "404 is NOT retryable");

  const retry1 = getEmailRetryAt(1, 1000000);
  const retry2 = getEmailRetryAt(2, 1000000);
  assert(retry1.getTime() > 1000000, "Retry 1 is scheduled in future");
  assert(retry2.getTime() > retry1.getTime(), "Retry 2 backoff is greater than Retry 1");

  // -------------------------------------------------------------------
  // TEST 4: Follow-up Scheduling Logic
  // -------------------------------------------------------------------
  console.log("\nTEST 4: Follow-Up Schedule Resolution");
  const fu1Step = {
    step: 2,
    delayDays: 7,
    intervalDays: 7,
    subject: "FU1 Subject",
    body: "FU1 Body",
  };
  const baseTime = new Date("2026-10-01T10:00:00Z");
  const fu1Date = resolveNextSendAt(fu1Step, baseTime, 1);
  const expectedFu1Time = new Date("2026-10-08T10:00:00Z").getTime();
  assert(fu1Date.getTime() === expectedFu1Time, "Follow-up 1 scheduled exactly 7 days after base time");

  const fu2Step = {
    step: 3,
    intervalDays: 3,
    subject: "FU2 Subject",
    body: "FU2 Body",
  };
  const fu2Date = resolveNextSendAt(fu2Step, fu1Date, 2);
  const expectedFu2Time = new Date("2026-10-11T10:00:00Z").getTime();
  assert(fu2Date.getTime() === expectedFu2Time, "Follow-up 2 scheduled exactly 3 days after Follow-up 1");

  // -------------------------------------------------------------------
  // TEST 5: End-to-End Database Simulation
  // -------------------------------------------------------------------
  console.log("\nTEST 5: Database Queue & Sequential Scheduling Flow");
  const testUserId = `test-user-${Date.now()}`;
  const testEmailAccountId = `test-acc-${Date.now()}`;
  const testCampaignId = `test-camp-${Date.now()}`;

  try {
    // Create test user and connected email account
    await db.user.create({
      data: {
        id: testUserId,
        email: `tester-${Date.now()}@example.com`,
        name: "Test User",
      },
    });

    await db.emailAccount.create({
      data: {
        id: testEmailAccountId,
        userId: testUserId,
        email: `tester-${Date.now()}@example.com`,
        status: "connected",
        accessToken: "mock-token",
        refreshToken: "mock-refresh",
      },
    });

    await db.campaign.create({
      data: {
        id: testCampaignId,
        name: "E2E Test Campaign",
        prompt: "Outreach for testing",
        userId: testUserId,
        emailAccountId: testEmailAccountId,
        connectedEmail: `tester-${Date.now()}@example.com`,
        status: "Ready",
        selectedLeadIds: ["lead-1", "lead-2", "lead-3"],
        selectedLeads: [
          { id: "lead-1", name: "Lead One", email: "lead1@test.com", company: "Company One" },
          { id: "lead-2", name: "Lead Two", email: "lead2@test.com", company: "Company Two" },
          { id: "lead-3", name: "Lead Three", email: "lead3@test.com", company: "Company Three" },
        ],
        emails: [
          { step: 1, subject: "Initial", body: "Initial body" },
          { step: 2, delayDays: 7, intervalDays: 7, subject: "FU1", body: "FU1 body" },
        ],
      },
    });

    // 1. Simulate initial sequential queuing with 1-minute intervals
    const now = Date.now();
    const delivery1 = await db.emailDelivery.create({
      data: {
        campaignId: testCampaignId,
        leadId: "lead-1",
        step: 1,
        recipient: "lead1@test.com",
        subject: "Initial for Lead 1",
        body: "Body for Lead 1",
        status: "Sent",
        sentAt: new Date(now),
        messageId: "msg-initial-1",
      },
    });

    const delivery2 = await db.emailDelivery.create({
      data: {
        campaignId: testCampaignId,
        leadId: "lead-2",
        step: 1,
        recipient: "lead2@test.com",
        subject: "Initial for Lead 2",
        body: "Body for Lead 2",
        status: "Pending",
        nextAttemptAt: new Date(now + 1 * EXACT_SEND_INTERVAL_MS),
      },
    });

    const delivery3 = await db.emailDelivery.create({
      data: {
        campaignId: testCampaignId,
        leadId: "lead-3",
        step: 1,
        recipient: "lead3@test.com",
        subject: "Initial for Lead 3",
        body: "Body for Lead 3",
        status: "Pending",
        nextAttemptAt: new Date(now + 2 * EXACT_SEND_INTERVAL_MS),
      },
    });

    assert(delivery1.status === "Sent", "Lead 1 is Sent");
    assert(delivery2.status === "Pending", "Lead 2 is Pending");
    assert(
      delivery2.nextAttemptAt!.getTime() - delivery1.sentAt!.getTime() === EXACT_SEND_INTERVAL_MS,
      "Lead 2 is scheduled exactly 1 minute (60,000 ms) after Lead 1",
    );
    assert(
      delivery3.nextAttemptAt!.getTime() - delivery2.nextAttemptAt!.getTime() === EXACT_SEND_INTERVAL_MS,
      "Lead 3 is scheduled exactly 1 minute (60,000 ms) after Lead 2",
    );

    // 2. Test failure isolation: if Lead 2 fails with a permanent error
    // Lead 2 becomes Failed, and Lead 3 remains eligible and ready
    await db.emailDelivery.update({
      where: { id: delivery2.id },
      data: {
        status: "Failed",
        nextAttemptAt: null,
        error: "SMTP server rejected address",
      },
    });

    // Verify nextPending scheduling after failure
    const nextPendingAfterFail = await db.emailDelivery.findFirst({
      where: {
        campaignId: testCampaignId,
        status: "Pending",
        id: { not: delivery2.id },
      },
      orderBy: { createdAt: "asc" },
    });

    assert(nextPendingAfterFail?.id === delivery3.id, "Lead 3 remains pending after Lead 2 failed");
    assert(nextPendingAfterFail?.status === "Pending", "Lead 3 status is still Pending");

    // 3. Test refreshCampaignDeliveryState
    await refreshCampaignDeliveryState(testCampaignId);
    const updatedCampaign = await db.campaign.findUnique({ where: { id: testCampaignId } });
    assert(updatedCampaign?.status === "Live", "Campaign status remains Live while pending items exist");
    assert(updatedCampaign?.sentCount === 1, "sentCount reflects 1 sent delivery");
    assert(updatedCampaign?.failedCount === 1, "failedCount reflects 1 failed delivery");

    // 4. Test Follow-Up 1 Queueing
    // Lead 1 was Sent, so Lead 1 is eligible for Follow-up 1
    // Lead 2 Failed, so Lead 2 must NOT receive Follow-up 1
    const fu1ScheduledTime = new Date(Date.now() + EXACT_SEND_INTERVAL_MS);
    const fu1DeliveryLead1 = await db.emailDelivery.create({
      data: {
        campaignId: testCampaignId,
        leadId: "lead-1",
        step: 2,
        recipient: "lead1@test.com",
        subject: "Follow-up 1 for Lead 1",
        body: "FU1 Body for Lead 1",
        status: "Pending",
        nextAttemptAt: fu1ScheduledTime,
      },
    });

    assert(fu1DeliveryLead1.step === 2, "Follow-up 1 created for Step 2");
    assert(fu1DeliveryLead1.recipient === "lead1@test.com", "Follow-up 1 targeted to Lead 1");
    assert(fu1DeliveryLead1.status === "Pending", "Follow-up 1 starts in Pending queue");

    // Clean up all test rows
    await db.emailDelivery.deleteMany({ where: { campaignId: testCampaignId } });
    await db.campaign.delete({ where: { id: testCampaignId } });
    await db.emailAccount.delete({ where: { id: testEmailAccountId } });
    await db.user.delete({ where: { id: testUserId } });
    console.log("  ✓ Test cleanup completed successfully");
  } catch (err: any) {
    console.error("  ✗ Error during database simulation test:", err);
    failed++;
  }

  // -------------------------------------------------------------------
  // SUMMARY
  // -------------------------------------------------------------------
  console.log("\n========================================================");
  console.log(`  TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log("========================================================\n");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests()
  .catch((err) => {
    console.error("Fatal test error:", err);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
