import type { Metadata } from "next";
import { SITE_SHARE_IMAGE } from "@/lib/site";
import { areaById } from "@/lib/learn-areas";
import { AreaHero, AreaPage } from "@/components/areas/area-page";
import { pickFilter } from "@/components/areas/filter-chips";
import { TutorVoicePreview, type TutorBoard } from "@/components/voice/tutor-voice-preview";
import { VoiceHubClient } from "@/components/voice/voice-hub-client";
import { VOICE_MODES, type VoiceMode } from "@/shared/voice/modes";

export const metadata: Metadata = {
  title: "Voice AI tutors",
  description:
    "Practice out loud across five modes: learn new topics with a live board, run realistic scenarios, do mock interviews, talk through exercises, or test recall from memory.",
  alternates: { canonical: "/voice" },
  openGraph: { title: "Voice AI tutors on Edorax", url: "/voice", images: [SITE_SHARE_IMAGE] },
};

type Line = { who: "agent" | "you"; text: string };

const SAMPLE_TUTOR: { label: string; caption: string; board: TutorBoard; call: Line[] } = {
  label: "System Design",
  caption: "This box is the load balancer. Watch what happens when one server slows down.",
  board: { kind: "diagram" },
  call: [
    { who: "agent", text: "Hi, I'm your System Design tutor. What do you already know, and what feels hard?" },
    { who: "you", text: "I know what a server is, but not much more." },
    { who: "agent", text: "Then we start as a beginner. I'll draw as we go." },
    { who: "you", text: "Wait, what is a load balancer for?" },
    { who: "agent", text: "This box is the load balancer. Watch what happens when one server slows down." },
  ],
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function VoicePage({ searchParams }: { searchParams: SearchParams }) {
  const area = areaById("voice");
  const query = await searchParams;
  const rawMode = pickFilter(query.mode, VOICE_MODES as readonly string[]);
  const initialMode: VoiceMode = (rawMode as VoiceMode | null) ?? "learn-new";
  const initialPresetId = typeof query.topic === "string" ? query.topic : undefined;

  return (
    <AreaPage>
      <AreaHero
        eyebrow="Voice AI"
        title={area.name}
        status={area.status}
        mood="happy"
        intro="Pick a mode and talk it through out loud. Switch between Learn new, Scenario, Interview, Exercise, and Recall, or type whenever you prefer."
      />

      <div className="mt-8">
        <VoiceHubClient initialMode={initialMode} initialPresetId={initialPresetId} />
      </div>

      {/* data-nosnippet: sample transcript preview for visitors browsing before signing in. */}
      <details className="group mt-10 border-t border-border pt-4" data-nosnippet="">
        <summary className="flex min-h-11 cursor-pointer list-none items-center text-base font-bold outline-none focus-visible:outline-3 focus-visible:outline-brand-yellow [&::-webkit-details-marker]:hidden">
          Preview how a live tutor call looks
        </summary>
        <div className="mt-4 space-y-4">
          <TutorVoicePreview
            name={SAMPLE_TUTOR.label}
            caption={SAMPLE_TUTOR.caption}
            board={SAMPLE_TUTOR.board}
          />
          <ol className="max-w-2xl space-y-2" aria-label={`Sample call with the ${SAMPLE_TUTOR.label} tutor`}>
            {SAMPLE_TUTOR.call.map((line, i) => (
              <li key={i} className="text-sm">
                <span className="font-bold">{line.who === "agent" ? "Tutor" : "You"}: </span>
                <span className="text-muted-foreground">{line.text}</span>
              </li>
            ))}
          </ol>
        </div>
      </details>
    </AreaPage>
  );
}
