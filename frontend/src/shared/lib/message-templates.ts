// GENERATED from server/src/shared — do not edit here. Run `pnpm sync-shared` in server/.
// Ready-made messages an instructor can send a learner, from the learner list, the evaluation page
// or a conversation. Every one is a starting point the instructor edits before sending.
// {name} becomes the learner's first name and {course} the course title, filled in for each
// learner, so one message sent to many people still reads as personal.

export const MESSAGE_TEMPLATE_KEYS = ["kudos", "congratulations", "nudge", "reminder", "checkIn"] as const;
export type MessageTemplateKey = (typeof MESSAGE_TEMPLATE_KEYS)[number];

export type MessageTemplate = { key: MessageTemplateKey; label: string; text: string };

export const MESSAGE_TEMPLATES: readonly MessageTemplate[] = [
  {
    key: "kudos",
    label: "Kudos",
    text: "Hi {name}, great work in {course}! I can see the effort you are putting in. Keep going, you are doing really well.",
  },
  {
    key: "congratulations",
    label: "Congratulations",
    text: "Congratulations {name}! You reached a big step in {course}. Well done, and thank you for the hard work.",
  },
  {
    key: "nudge",
    label: "Nudge",
    text: "Hi {name}, I noticed you have not opened {course} for a while. Is anything blocking you? Even 20 minutes today will get you moving again.",
  },
  {
    key: "reminder",
    label: "Reminder",
    text: "Hi {name}, a quick reminder about {course}: you have answers or a chapter waiting for you. Pick up where you left off when you can.",
  },
  {
    key: "checkIn",
    label: "Check in",
    text: "Hi {name}, how is {course} going for you? If anything is confusing or you are stuck, reply here and I will help.",
  },
];

export function messageTemplate(key: MessageTemplateKey): MessageTemplate {
  return MESSAGE_TEMPLATES.find((template) => template.key === key)!;
}

/** First word of a name, or "there" when we have no name. */
export function firstName(name: string | null | undefined): string {
  const first = name?.trim().split(/\s+/)[0];
  return first || "there";
}

export function fillMessageTemplate(text: string, input: { learnerName: string | null | undefined; courseTitle: string }): string {
  return text.replaceAll("{name}", firstName(input.learnerName)).replaceAll("{course}", input.courseTitle);
}
