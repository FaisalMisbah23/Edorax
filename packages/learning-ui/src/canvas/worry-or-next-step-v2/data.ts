import type { StateMachineSpec } from "../renderers/state-machine/types";

// Steady Hearts course, chapter 1.2 "What you know and what only Allah knows"
// (version 2 voice, slug worry-or-next-step-v2; the live version 1 chapter keeps
// worry-or-next-step). On Sunday, a week after her draft, Yasmin writes down six
// questions, leaves the five only Allah knows with Him in du'a, finds the small
// part beside each that is hers, and picks one step. The last step shows what
// happens when she skips the sort. Every fact matches the chapter. See spec.md.
export const worryOrNextStepV2: StateMachineSpec = {
  kind: "state-machine",
  title: "From a worry loop to one step for today",
  purpose: "Sort a worrying week gently into what only Allah knows and what is yours to do, and see how the sort leads to one small step.",
  summary:
    "Yasmin is caught in a loop of checking her phone and imagining the worst. She writes down six questions. Five of them only Allah knows: when the client will reply, whether he likes her work, whether he will pay for the rest of the project, the scholarship result and tomorrow's power hours. She leaves them with Allah in du'a. Beside each one is a small part that is hers: the kind follow-up she already sent on Wednesday, being ready for changes, notes for a possible interview, asking about the power schedule and looking for new work. She picks one step for today: two proposals for new work at 10:00 while the power is on. Skipping the sort sends her back into the loop.",
  states: [
    { id: "loop", name: "Worry loop", sub: "check, imagine, again", col: 0, row: 0 },
    { id: "list", name: "Write it down", sub: "six questions", col: 1, row: 0 },
    { id: "unseen", name: "Only Allah knows", sub: "five of the six", col: 2, row: 0 },
    { id: "mine", name: "Mine to do", sub: "the part beside each", col: 2, row: 1 },
    { id: "step", name: "Today's step", sub: "one, small, now", col: 1, row: 1 },
    { id: "done", name: "Step taken", sub: "the rest in du'a", col: 0, row: 1 },
  ],
  edges: [
    { from: "loop", to: "list", label: "stop, list" },
    { from: "list", to: "unseen", label: "sort" },
    { from: "unseen", to: "mine", label: "and" },
    { from: "mine", to: "step", label: "pick one" },
    { from: "step", to: "done", label: "do it" },
  ],
  steps: [
    {
      state: "loop",
      edge: 0,
      title: "The loop",
      note: "It is Sunday, a week since Yasmin sent her draft. She sent a kind follow-up on Wednesday, and there is still no reply. She checks her phone, imagines the worst and checks again. Each turn asks the same question that nobody can answer yet.",
      chips: ["a week since the draft", "follow-up sent Wednesday"],
    },
    {
      state: "list",
      edge: 1,
      title: "Write every question down",
      note: "She writes six questions in her notebook. When will he reply? Does he like my work? Will he pay for the rest of the project? Will I get the scholarship? When will the power come tomorrow? Should I look for new work while I wait? One heavy cloud becomes six separate questions.",
    },
    {
      state: "unseen",
      edge: 2,
      title: "Sort: what only Allah knows",
      note: "Yasmin does not yet know the answers to five of the six. Allah knows them fully, and some answers may become known to her later. With Allah are the keys of the unseen, and only He knows them (Quran 6:59). Like Abu Hurairah, may Allah be pleased with him, with what was not in his hands, she takes these five to Allah in du'a.",
      chips: ["the reply", "his opinion", "the payment", "the result", "the power"],
    },
    {
      state: "mine",
      edge: 3,
      title: "Find the small part that is hers",
      note: "Beside each unknown there is something small she can do. Her kind follow-up is already sent, so that part can rest. She can be ready to make changes calmly if he asks. She can prepare notes for a possible scholarship interview. She can ask a neighbour about this week's power schedule. And the sixth question is hers to answer: yes, she can look for new work now.",
    },
    {
      state: "step",
      edge: 4,
      title: "Pick one step for today",
      note: "She does not try to do everything at once. Today's step is two proposals for new work, written at 10:00 while the power is on. Her interview notes can wait for tomorrow.",
      chips: ["two proposals at 10:00", "interview notes tomorrow"],
    },
    {
      state: "done",
      tone: "good",
      outcome: "one step taken",
      title: "Step taken, the rest in du'a",
      note: "The proposals are sent. The client's reply is still unknown, and she may still feel worried. But her Sunday is no longer about checking. She has done her small part today, and she has asked Allah for help with the rest.",
    },
    {
      state: "loop",
      tone: "bad",
      outcome: "back in the loop",
      title: "What happens without the sort",
      note: "If she tries to answer those five questions herself, by guessing and checking, she goes straight back into the loop. She cannot answer them today, so the loop has no way out.",
    },
  ],
  tryThis: [
    "Check your prediction at step 4: how many of Yasmin's six questions have a small part beside them that is hers?",
    "Pick one question from step 3. Which small part in step 4 sits beside it?",
  ],
  limits:
    "Real weeks are messier: some questions are partly known and partly unseen, and some steps take more than a day. The sort does not take the worry away at once. It gives the worry somewhere to go: the unseen part to Allah in du'a, and the rest into one small step.",
};
