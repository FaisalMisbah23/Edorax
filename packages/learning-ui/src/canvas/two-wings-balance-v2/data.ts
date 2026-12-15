import type { StateMachineSpec } from "../renderers/state-machine/types";

// Steady Hearts course (faith-and-resilience), chapter 4.3 "Hope and fear in
// balance" (version 2). Same states, edges, layout and steps as
// two-wings-balance; only text changes. Round 2: the three "so" edge labels
// now name the day instead ("on Monday", "on Thursday", "this week"), so the
// picture reads as Ahmad's example, not a rule that always gives one result. Changes: step 2 no longer claims to
// know what the lost client means (we cannot know; do not decide it is a
// punishment); step 3 cites only Quran 39:53, the verse the chapter teaches;
// step 8 no longer says the outcome came from the wings; the tryThis lines are
// optional and offer Ahmad's case. Every fact matches the chapter.
export const twoWingsBalanceV2: StateMachineSpec = {
  kind: "state-machine",
  title: "Two wings: hope and fear",
  purpose: "Follow Ahmad's week with one wing missing, and then with the missing wing added.",
  summary:
    "In Ahmad's week, with only fear he falls into despair and stops asking; with only hope he becomes careless about an untruth to a client; with hope added on Monday and care added on Thursday, he makes dua and does honest work.",
  states: [
    { id: "fear", name: "Only fear", sub: "one wing", col: 0, row: 0 },
    { id: "both", name: "Both wings", sub: "hope and fear", col: 1, row: 0 },
    { id: "hope", name: "Only hope", sub: "one wing", col: 2, row: 0 },
    { id: "despair", name: "Despair", sub: "stops asking", col: 0, row: 1 },
    { id: "steady", name: "Steady, acting", sub: "dua and honest work", col: 1, row: 1 },
    { id: "careless", name: "Careless", sub: "wrongs ignored", col: 2, row: 1 },
  ],
  edges: [
    { from: "fear", to: "despair", label: "on Monday" },
    { from: "hope", to: "careless", label: "on Thursday" },
    { from: "fear", to: "both", label: "add hope" },
    { from: "hope", to: "both", label: "add fear" },
    { from: "both", to: "steady", label: "this week" },
  ],
  steps: [
    {
      state: "both",
      title: "Two wings",
      note: "A picture attributed to the scholar Ibn al-Qayyim compares the heart on its way to Allah to a bird: love is its head, and fear and hope are its two wings. Allah tells us to call on Him with fear and hope (Quran 7:56).",
      chips: ["Quran 7:56", "Quran 17:57"],
    },
    {
      state: "fear",
      title: "Monday: only fear",
      note: "A bakery chose another designer. Ahmad thinks of his past mistakes and decides: Allah will not open a door for someone like me. He cannot know what the lost client means, and it is not his to call it a punishment. What hurts him is what he has decided about Allah's mercy.",
      chips: ["fear with no hope"],
    },
    {
      state: "despair",
      edge: 0,
      tone: "bad",
      outcome: "one wing",
      title: "Despair",
      note: "He makes no dua that night and does not send the pitch he planned. Allah says to those who have wronged themselves: do not despair of Allah's mercy (Quran 39:53).",
      chips: ["Quran 39:53"],
    },
    {
      state: "hope",
      title: "Thursday: only hope",
      note: "He tells a cafe owner the menu is 'almost finished' when he has not started, and thinks: Allah is merciful; a small untruth to a client is nothing.",
      chips: ["hope with no fear"],
    },
    {
      state: "careless",
      edge: 1,
      tone: "bad",
      outcome: "one wing",
      title: "Carelessness",
      note: "This is hope with no care about his own wrong choice. The verse that tells us to call on Allah with hope also says His mercy is near to those who do good (Quran 7:56).",
    },
    {
      state: "both",
      edge: 2,
      title: "Monday, mended: add hope",
      note: "Ahmad remembers that Allah says: I am as My servant thinks of Me (Sahih al-Bukhari 7405). His mistakes are not bigger than Allah's mercy. He makes dua that night.",
      chips: ["Sahih al-Bukhari 7405"],
    },
    {
      state: "both",
      edge: 3,
      title: "Thursday, mended: add fear",
      note: "He feels uneasy about his message. That unease is the care that fear of Allah can bring to his own choices. He writes to the cafe owner with the truth and a real date: Sunday at noon.",
      chips: ["care about his own choices"],
    },
    {
      state: "steady",
      edge: 4,
      tone: "good",
      outcome: "both wings",
      title: "Steady and acting",
      note: "By the end of the week: one dua, one pitch sent, one honest correction and one menu delivered on Sunday at 11:00, an hour early. In Ahmad's example, hope goes with his dua and care goes with his correction. The results were Allah's to give.",
      chips: ["dua", "pitch sent", "truth told", "menu delivered"],
    },
  ],
  tryThis: [
    "At step 3, check the prediction you made above the canvas: what did Ahmad's heart need on Monday night, more hope or more fear?",
    "Compare steps 6 and 7. Each evening gets the wing it was missing, not more of the wing it had. If you wish, ask which wing you or Ahmad lose more often.",
  ],
  limits:
    "The two wings are a picture attributed to a scholar, used to make a Quranic balance easy to see; they are not a measurement, and the canvas does not score anyone's hope, fear or faith. Fear of Allah includes awareness of His judgment and His punishment (Quran 17:57) and can make us careful about our choices; we cannot know that a particular hardship is a punishment, and the canvas never reads one that way.",
};
