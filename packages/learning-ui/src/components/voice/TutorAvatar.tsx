import { useId } from "react";

// A flat avatar for the AI interviewer or tutor. The face follows the voice: Gemini's Puck voice sounds
// male, the others (Kore, Zephyr, Aoede) sound female.
const MALE_VOICES = new Set(["Puck"]);

export function voiceGender(voice?: string): "male" | "female" {
  return voice && MALE_VOICES.has(voice) ? "male" : "female";
}

const INK = "#0A0F2C";
const COBALT = "#2434E0";
const YELLOW = "#FFC933";
const PAPER = "#F6F7FB";
const SKIN = "#EDB88E";
const SKIN_SHADE = "#DFA27A";
const HAIR = "#2B1B14";

export function TutorAvatar({ voice, className }: { voice?: string; className?: string }) {
  const clipId = useId();
  const male = voiceGender(voice) === "male";
  return (
    <svg
      viewBox="0 0 120 120"
      className={className}
      role="img"
      aria-label={male ? "Interviewer avatar, male voice" : "Interviewer avatar, female voice"}
    >
      <defs>
        <clipPath id={clipId}>
          <rect width="120" height="120" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect width="120" height="120" fill={COBALT} />
        {male ? null : <path d="M33 58 C30 26 46 17 60 17 C74 17 90 26 87 58 L92 100 L28 100 Z" fill={HAIR} />}
        <path d="M14 124 C14 98 36 88 60 88 C84 88 106 98 106 124 Z" fill={male ? PAPER : YELLOW} />
        <path d="M50 88 L60 100 L70 88 Z" fill={male ? INK : PAPER} />
        <rect x="52" y="72" width="16" height="20" fill={SKIN_SHADE} />
        <ellipse cx="60" cy="54" rx="22" ry="26" fill={SKIN} />
        {male ? (
          <path d="M37 50 C35 26 50 19 60 19 C72 19 85 26 83 50 C78 39 67 34 60 34 C52 34 42 39 37 50 Z" fill={HAIR} />
        ) : (
          <path d="M37 48 C39 27 81 25 83 48 C73 36 51 34 37 48 Z" fill={HAIR} />
        )}
        <circle cx="51" cy="56" r="2.4" fill={INK} />
        <circle cx="69" cy="56" r="2.4" fill={INK} />
        <path d="M53 67 Q60 73 67 67" stroke={INK} strokeWidth="2" fill="none" strokeLinecap="round" />
      </g>
    </svg>
  );
}
