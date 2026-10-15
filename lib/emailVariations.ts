import type { Lead } from "@/types";
import { personalizeEmailBody, personalizeText } from "@/lib/campaigns";

export interface HumanEmailVariation {
  id: string;
  name: string;
  style: "consultative" | "observation" | "direct" | "collaborative" | "resource";
  sequence: [
    { step: 1; delayDays: 0; intervalDays: 0; subject: string; body: string },
    { step: 2; delayDays: 7; intervalDays: 7; subject: string; body: string },
    { step: 3; delayDays: 10; intervalDays: 3; subject: string; body: string }
  ];
}

/**
 * 5 distinct human-written, conversational, non-robotic email variations.
 * Specifically crafted to avoid spam trigger words, fake urgency, and robotic AI jargon.
 * Strictly adheres to 3-step sequence: Step 1 (Initial), Step 2 (Follow-up 1), Step 3 (Follow-up 2).
 */
export const HUMAN_EMAIL_VARIATIONS: HumanEmailVariation[] = [
  // Format 1: Direct & Problem-Focused
  {
    id: "variation-1-direct",
    name: "Direct & Relevant",
    style: "direct",
    sequence: [
      {
        step: 1,
        delayDays: 0,
        intervalDays: 0,
        subject: "Question regarding {{company}}'s outbound operations",
        body: `Hi {{first_name}},\n\nI noticed you're leading {{role}} efforts at {{company}}. Given your team's focus in the {{industry}} space, I wanted to see how you're currently handling prospect sourcing and outbound workflow.\n\nWe help teams streamline lead targeting without the usual manual overhead.\n\nWould you be open to a brief 5-minute conversation sometime this week?\n\nBest,\n{{sender_name}}`,
      },
      {
        step: 2,
        delayDays: 7,
        intervalDays: 7,
        subject: "Following up: {{company}} outbound operations",
        body: `Hi {{first_name}},\n\nChecking back on this to see if improving outbound efficiency is something {{company}} is evaluating this quarter.\n\nIf you have a quick minute Thursday or Friday, I'd be glad to share how similar teams in {{industry}} approach this.\n\nBest,\n{{sender_name}}`,
      },
      {
        step: 3,
        delayDays: 10,
        intervalDays: 3,
        subject: "Closing the loop for {{company}}",
        body: `Hi {{first_name}},\n\nI understand you're busy running things at {{company}}. I won't crowd your inbox—if this isn't a priority right now, no worries at all.\n\nFeel free to reach out down the road if anything changes.\n\nBest regards,\n{{sender_name}}`,
      },
    ],
  },

  // Format 2: Observation & Curiosity-Driven
  {
    id: "variation-2-observation",
    name: "Observation & Role Insight",
    style: "observation",
    sequence: [
      {
        step: 1,
        delayDays: 0,
        intervalDays: 0,
        subject: "Thought regarding your role at {{company}}",
        body: `Hi {{first_name}},\n\nSeeing your work as {{job_title}} at {{company}}, I wanted to reach out directly. Leaders in {{industry}} often tell us that keeping contact data accurate and outreach deliverability high takes far too much manual time.\n\nWe put together a clean approach to solve this for teams of your scale.\n\nWould you be against a quick introductory exchange?\n\nWarmly,\n{{sender_name}}`,
      },
      {
        step: 2,
        delayDays: 7,
        intervalDays: 7,
        subject: "Quick thought for {{first_name}} at {{company}}",
        body: `Hi {{first_name}},\n\nCircling back on my earlier note. I know your schedule at {{company}} is packed, but I wanted to make sure my note didn't get buried.\n\nHappy to send over a 2-minute overview if that's easier than finding time on the calendar.\n\nWarmly,\n{{sender_name}}`,
      },
      {
        step: 3,
        delayDays: 10,
        intervalDays: 3,
        subject: "Permission to close the loop",
        body: `Hi {{first_name}},\n\nSince I haven't heard back, I'll assume timing isn't right for {{company}} at the moment.\n\nWishing you and the team continued success in {{industry}}.\n\nWarmly,\n{{sender_name}}`,
      },
    ],
  },

  // Format 3: Peer & Collaborative Inquiry
  {
    id: "variation-3-collaborative",
    name: "Conversational & Peer Exchange",
    style: "collaborative",
    sequence: [
      {
        step: 1,
        delayDays: 0,
        intervalDays: 0,
        subject: "Quick question for {{first_name}}",
        body: `Hi {{first_name}},\n\nReaching out because I've been following what {{company}} is doing in {{location}}.\n\nAre you the person who oversees outbound sales growth and client acquisition initiatives for the team?\n\nIf so, I'd welcome the chance to connect briefly and see if what we're building aligns with your goals.\n\nCheers,\n{{sender_name}}`,
      },
      {
        step: 2,
        delayDays: 7,
        intervalDays: 7,
        subject: "Re: Quick question for {{first_name}}",
        body: `Hi {{first_name}},\n\nJust bumping this in your inbox in case it caught you in between meetings. Does exploring ways to accelerate {{company}}'s pipeline make sense right now?\n\nHappy to work around your availability if you have a quick 10 minutes.\n\nCheers,\n{{sender_name}}`,
      },
      {
        step: 3,
        delayDays: 10,
        intervalDays: 3,
        subject: "Final check-in for {{company}}",
        body: `Hi {{first_name}},\n\nI know timing is everything. If pipeline growth isn't on the front burner for {{company}} today, I'll leave the ball in your court.\n\nThanks for your time either way.\n\nCheers,\n{{sender_name}}`,
      },
    ],
  },

  // Format 4: Consultative & Value-Oriented
  {
    id: "variation-4-consultative",
    name: "Consultative & Practical Value",
    style: "consultative",
    sequence: [
      {
        step: 1,
        delayDays: 0,
        intervalDays: 0,
        subject: "Ideas for {{company}}'s outreach strategy",
        body: `Hi {{first_name}},\n\nWith {{industry}} evolving rapidly, several {{role}} leaders have mentioned that prospect response rates have dropped across traditional channels.\n\nWe've identified a straightforward framework that helps companies like {{company}} protect inbox placement and spark genuine conversations.\n\nWould you be open to hearing how this might fit your team's current focus?\n\nSincerely,\n{{sender_name}}`,
      },
      {
        step: 2,
        delayDays: 7,
        intervalDays: 7,
        subject: "Ideas for {{company}} - quick follow-up",
        body: `Hi {{first_name}},\n\nFollowing up to see if you had a moment to look over my previous message. We recently helped a team in the {{industry}} space increase their meeting booking rate by 3x without increasing sending volume.\n\nWould next Tuesday work for a quick introductory chat?\n\nSincerely,\n{{sender_name}}`,
      },
      {
        step: 3,
        delayDays: 10,
        intervalDays: 3,
        subject: "Parting thoughts for {{company}}",
        body: `Hi {{first_name}},\n\nI don't want to become an unwelcome presence in your inbox. I'll take a step back, but please feel free to reach out if you'd ever like to exchange notes on outbound strategy.\n\nAll the best,\n{{sender_name}}`,
      },
    ],
  },

  // Format 5: Lightweight & Low-Pressure Resource
  {
    id: "variation-5-resource",
    name: "Low Friction & Brief Touchpoint",
    style: "resource",
    sequence: [
      {
        step: 1,
        delayDays: 0,
        intervalDays: 0,
        subject: "{{company}} + outbound growth",
        body: `Hi {{first_name}},\n\nHope you're having a productive week. Reaching out briefly to see if {{company}} is actively exploring new outbound lead generation workflows.\n\nWe provide verified B2B intelligence and deliverability tooling designed specifically for {{industry}} organizations.\n\nCould I send over a quick 3-point summary for your review?\n\nThanks,\n{{sender_name}}`,
      },
      {
        step: 2,
        delayDays: 7,
        intervalDays: 7,
        subject: "Quick follow-up for {{company}}",
        body: `Hi {{first_name}},\n\nWanted to quickly check in on this. Even if you're already set with your current stack, I'd be glad to share a few benchmarks from other {{role}} peers.\n\nWould you be open to a 5-minute conversation this week?\n\nThanks,\n{{sender_name}}`,
      },
      {
        step: 3,
        delayDays: 10,
        intervalDays: 3,
        subject: "Stepping back for now - {{company}}",
        body: `Hi {{first_name}},\n\nSeems like your plate is full right now—completely understandable. I'll pause our outreach here.\n\nIf things shift for {{company}} down the road, you know where to find me.\n\nThanks again,\n{{sender_name}}`,
      },
    ],
  },
];

/**
 * Deterministically selects one of the 5 human variations based on lead attributes
 * so that a lead receives consistent, tailored messaging across steps, while
 * different leads in the same campaign get varied, distinct email copy.
 */
export function getVariationForLead(lead: Partial<Lead>, index = 0): HumanEmailVariation {
  const seedString = `${lead.id || ""}-${lead.email || ""}-${lead.company || ""}-${index}`;
  let hash = 0;
  for (let i = 0; i < seedString.length; i++) {
    hash = (hash << 5) - hash + seedString.charCodeAt(i);
    hash |= 0;
  }
  const selectedIndex = Math.abs(hash) % HUMAN_EMAIL_VARIATIONS.length;
  return HUMAN_EMAIL_VARIATIONS[selectedIndex];
}

/**
 * Renders a full 3-step sequence personalized for a specific lead using a human variation format.
 */
export function generateHumanPersonalizedSequence(
  lead: Partial<Lead>,
  leadIndex = 0,
  senderName = "LeadLens"
): { step: number; delayDays: number; intervalDays: number; subject: string; body: string; manuallyEdited: boolean }[] {
  const variation = getVariationForLead(lead, leadIndex);
  return variation.sequence.map((item) => {
    const rawSubject = item.subject.replace(/\{\{\s*sender_?name\s*\}\}/gi, senderName);
    const rawBody = item.body.replace(/\{\{\s*sender_?name\s*\}\}/gi, senderName);

    const subject = personalizeText(rawSubject, lead);
    const body = personalizeEmailBody(rawBody, lead);

    return {
      step: item.step,
      delayDays: item.delayDays,
      intervalDays: item.intervalDays,
      subject,
      body,
      manuallyEdited: false,
    };
  });
}
