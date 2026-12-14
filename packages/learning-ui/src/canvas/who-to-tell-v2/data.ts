import type { StateMachineSpec } from "../renderers/state-machine/types";

// Steady Hearts course (faith-and-resilience), chapter 7.3 "Caring for body and
// mind, and asking for help", version 2 text. Same states, edges and edge
// labels as who-to-tell; only the text changes, to match the version 2 chapter
// (no Khadijah story here, since module 5 tells it; Bukhari 6011 and 5199
// instead). Yasmin has carried three heavy weeks alone. The canvas follows the
// road where she tells nobody and the road where she tells a real person, her
// mentor and a doctor. It models her steps only; it never diagnoses and says
// nothing about medication.
export const whoToTellV2: StateMachineSpec = {
  kind: "state-machine",
  title: "Who to tell when it gets heavy",
  purpose: "See that when you are overwhelmed, the next step is a real person: someone you trust, your mentor or coordinator, and a doctor or counsellor.",
  summary:
    "After three heavy weeks, Yasmin can tell nobody and keep carrying it alone. Or she can tell her friend Mariam, then her mentor, who helps her put down some favours and asks about a doctor. The doctor checks her and suggests a counsellor, and she ends with a plan that has rest, care and her prayers in it.",
  states: [
    { id: "heavy", name: "Heavy for weeks", sub: "tell anyone?", col: 0, row: 0 },
    { id: "trust", name: "Someone you trust", sub: "a friend, family", col: 1, row: 0 },
    { id: "mentor", name: "Your mentor", sub: "or the coordinator", col: 2, row: 0 },
    { id: "pro", name: "Doctor, counsellor", sub: "treatment", col: 2, row: 1 },
    { id: "plan", name: "A plan with care", sub: "rest, treat, pray", col: 1, row: 1 },
    { id: "alone", name: "Carry it alone", sub: "still heavy", col: 0, row: 1 },
  ],
  edges: [
    { from: "heavy", to: "trust", label: "yes" },
    { from: "heavy", to: "alone", label: "no" },
    { from: "trust", to: "mentor", label: "also tell" },
    { from: "mentor", to: "pro", label: "yes" },
    { from: "pro", to: "plan", label: "plan care" },
  ],
  steps: [
    {
      state: "heavy",
      title: "Three heavy weeks",
      note: "Yasmin has slept four or five hours a night for three weeks. She lies awake even when she has time to sleep, and small tasks feel very heavy. She has stopped joining the Saturday call. The question is: will she tell anyone?",
      chips: ["poor sleep", "tasks feel heavy", "pulling away"],
    },
    {
      state: "alone",
      edge: 1,
      tone: "bad",
      outcome: "still heavy",
      title: "If she tells nobody",
      note: "She tells herself that everyone else has real problems, and that resting now would be lazy. The people who care about her do not know yet, so they cannot help. The weeks stay heavy, and she carries them alone.",
    },
    {
      state: "trust",
      edge: 0,
      tone: "good",
      outcome: "first step",
      title: "She tells someone she trusts",
      note: "On Thursday night she sends her friend Mariam a short voice message: 'I have not been well for three weeks.' Mariam calls back the same evening. She listens first, then reminds Yasmin that being tired is not failing. Believers are like one body: when one part hurts, the others feel it (Sahih al-Bukhari 6011).",
      chips: ["Sahih al-Bukhari 6011"],
    },
    {
      state: "mentor",
      edge: 2,
      title: "She tells her mentor",
      note: "Mariam encourages her to tell Reem, their mentor. Reem helps her choose which favours to put down for a while, and asks whether she has seen a doctor. For you, this is your mentor or the fellowship coordinator.",
      chips: ["your mentor", "or the fellowship coordinator"],
    },
    {
      state: "pro",
      edge: 3,
      title: "A doctor, then a counsellor",
      note: "The next week Yasmin goes to a clinic. The doctor checks her, asks about her sleep and her worries, and suggests she also talk to a counsellor. Seeking treatment is taking the means (Jami' at-Tirmidhi 2038, graded hasan sahih by at-Tirmidhi).",
      chips: ["Jami' at-Tirmidhi 2038", "Sahih al-Bukhari 5678"],
    },
    {
      state: "plan",
      edge: 4,
      tone: "good",
      outcome: "next step",
      title: "A plan with care in it",
      note: "She chooses a time to sleep and keeps it. She keeps one small act of service and puts the rest down for a while. She keeps her prayers and her du'a, and she will tell Reem on Saturday how the week went. Her body has a right over her (Sahih al-Bukhari 5199).",
      chips: ["a sleep time", "check in on Saturday"],
    },
    {
      state: "trust",
      tone: "good",
      outcome: "still open",
      title: "It is never too late to tell",
      note: "If you have already carried something alone for a long time, the road back is the same first step: tell one real person today. You do not need the right words. 'I have not been well for a while' is enough to begin.",
    },
  ],
  tryThis: [
    "Before step 3, check your prediction: what should Yasmin's first step be?",
    "At step 5, notice that the mentor does not replace the doctor, and the doctor does not replace prayer. Who does what in Yasmin's plan?",
  ],
  limits:
    "This is one order that often works; some people tell their mentor first, and that is fine. The canvas does not diagnose anything or say what treatment anyone needs: only a doctor or counsellor can do that. If you feel overwhelmed for a long time, or you have thoughts of harming yourself, talk to your mentor or the fellowship coordinator today. Talk to a doctor or counsellor too, if you can. This course does not replace professional care. If you are in danger right now, or might hurt yourself, please contact local emergency services or a person you trust straight away. You do not have to carry this alone.",
};
