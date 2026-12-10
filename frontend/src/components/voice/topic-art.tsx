// Flat illustrations for the voice topic cards. One small drawing per idea, in the brand colors.
// They are SVG, so there are no image files to load.

type Tone = "cobalt" | "yellow" | "ink";
export type ArtKind = "diagram" | "terminal" | "code" | "database" | "branch" | "alert" | "chat" | "layout" | "key" | "rollback" | "disk" | "cards" | "edit";

const TONES: Record<Tone, { bg: string; fg: string; accent: string }> = {
  cobalt: { bg: "#2434E0", fg: "#FFFFFF", accent: "#FFC933" },
  yellow: { bg: "#FFC933", fg: "#0A0F2C", accent: "#2434E0" },
  ink: { bg: "#0A0F2C", fg: "#FFFFFF", accent: "#FFC933" },
};

// Which drawing each topic uses. Topics not listed fall back to their mode's drawing.
const TOPIC_ART: Record<string, [ArtKind, Tone]> = {
  "system-design": ["diagram", "cobalt"],
  networking: ["diagram", "ink"],
  "ai-engineering": ["code", "yellow"],
  "git-basics": ["branch", "ink"],
  "linux-shell": ["terminal", "ink"],
  "sql-basics": ["database", "cobalt"],
  "js-async": ["code", "cobalt"],
  "checkout-spike": ["alert", "yellow"],
  "cache-stampede": ["database", "yellow"],
  "bad-deploy": ["rollback", "yellow"],
  "disk-full": ["disk", "ink"],
  "leaked-key": ["key", "cobalt"],
  "backend-system-design": ["diagram", "cobalt"],
  "behavioral-ownership": ["chat", "yellow"],
  "frontend-react": ["layout", "ink"],
  "sql-data": ["database", "ink"],
  "devops-cloud": ["terminal", "cobalt"],
  "rate-limiter-walkthrough": ["diagram", "yellow"],
  "sql-index-tuning": ["database", "yellow"],
  "url-shortener": ["diagram", "ink"],
  debounce: ["code", "ink"],
  "http-and-rest": ["chat", "cobalt"],
  "database-transactions": ["database", "cobalt"],
  "git-commands": ["branch", "cobalt"],
  "linux-commands": ["terminal", "yellow"],
  "css-layout": ["layout", "cobalt"],
  custom: ["edit", "yellow"],
};

const MODE_ART: Record<string, [ArtKind, Tone]> = {
  "learn-new": ["diagram", "cobalt"],
  scenario: ["alert", "yellow"],
  interview: ["chat", "ink"],
  exercise: ["code", "cobalt"],
  recall: ["cards", "yellow"],
};

function shapes(kind: ArtKind, fg: string, accent: string) {
  const line = { stroke: fg, strokeWidth: 4, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (kind) {
    case "diagram":
      return (
        <g>
          <path d="M72 92H92M150 92H170M228 92H248" {...line} />
          <rect x="14" y="68" width="58" height="48" {...line} />
          <rect x="92" y="68" width="58" height="48" fill={accent} stroke={accent} strokeWidth="4" />
          <rect x="170" y="68" width="58" height="48" {...line} />
          <rect x="248" y="68" width="58" height="48" {...line} />
          <path d="M121 116V146M199 116V146M277 116V146" {...line} strokeDasharray="2 8" />
        </g>
      );
    case "terminal":
      return (
        <g>
          <rect x="40" y="28" width="240" height="124" {...line} />
          <path d="M40 54H280" {...line} />
          <circle cx="56" cy="41" r="4" fill={accent} />
          <circle cx="72" cy="41" r="4" fill={fg} />
          <path d="M62 78L78 90L62 102" stroke={accent} strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M92 90H170" {...line} />
          <path d="M62 126H220" {...line} opacity="0.55" />
        </g>
      );
    case "code":
      return (
        <g>
          <path d="M118 52L72 90L118 128" {...line} />
          <path d="M202 52L248 90L202 128" {...line} />
          <path d="M176 44L144 136" stroke={accent} strokeWidth="6" strokeLinecap="round" />
        </g>
      );
    case "database":
      return (
        <g>
          <path d="M100 48V128A60 16 0 0 0 220 128V48" {...line} />
          <path d="M100 76A60 16 0 0 0 220 76M100 102A60 16 0 0 0 220 102" {...line} />
          <ellipse cx="160" cy="48" rx="60" ry="16" fill={accent} stroke={fg} strokeWidth="4" />
        </g>
      );
    case "branch":
      return (
        <g>
          <path d="M28 120H292" {...line} />
          <path d="M120 120C140 120 140 66 172 66H218C250 66 244 120 264 120" {...line} />
          {[60, 120, 264].map((x) => (
            <circle key={x} cx={x} cy="120" r="10" fill={fg} />
          ))}
          {[172, 218].map((x) => (
            <circle key={x} cx={x} cy="66" r="10" fill={accent} />
          ))}
        </g>
      );
    case "alert":
      return (
        <g>
          <path d="M160 34L228 148H92Z" {...line} />
          <path d="M160 72V110" stroke={fg} strokeWidth="7" strokeLinecap="round" />
          <circle cx="160" cy="128" r="5" fill={accent} />
          <path d="M20 110H62L74 90L90 134" stroke={accent} strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" opacity="0.9" />
        </g>
      );
    case "chat":
      return (
        <g>
          <path d="M40 40H180V100H92L66 124V100H40Z" {...line} />
          <path d="M60 62H160M60 78H128" {...line} opacity="0.6" />
          <path d="M140 108H280V160H254V176L228 160H140Z" fill={accent} stroke={accent} strokeWidth="4" strokeLinejoin="round" transform="translate(0 -16)" />
        </g>
      );
    case "layout":
      return (
        <g>
          <rect x="40" y="32" width="240" height="30" fill={accent} />
          <rect x="40" y="74" width="72" height="76" {...line} />
          <rect x="124" y="74" width="156" height="34" {...line} />
          <rect x="124" y="116" width="156" height="34" fill={fg} opacity="0.85" />
        </g>
      );
    case "key":
      return (
        <g>
          <circle cx="104" cy="90" r="30" stroke={accent} strokeWidth="8" fill="none" />
          <path d="M134 90H258M222 90V116M246 90V110" stroke={fg} strokeWidth="8" strokeLinecap="round" fill="none" />
        </g>
      );
    case "rollback":
      return (
        <g>
          <path d="M122 54A60 60 0 1 1 100 118" {...line} />
          <path d="M122 28V62H88" stroke={accent} strokeWidth="6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M146 92H176M146 112H196" {...line} opacity="0.6" />
        </g>
      );
    case "disk":
      return (
        <g>
          <rect x="44" y="44" width="232" height="92" {...line} />
          <circle cx="92" cy="90" r="22" {...line} />
          <circle cx="92" cy="90" r="5" fill={accent} />
          <rect x="140" y="80" width="112" height="20" {...line} />
          <rect x="140" y="80" width="104" height="20" fill={accent} />
        </g>
      );
    case "cards":
      return (
        <g>
          <rect x="62" y="42" width="116" height="84" {...line} transform="rotate(-9 120 84)" />
          <rect x="138" y="54" width="116" height="84" fill={accent} stroke={accent} strokeWidth="4" transform="rotate(7 196 96)" />
          <text x="196" y="118" textAnchor="middle" fontSize="52" fontWeight="800" fill={fg === "#0A0F2C" ? "#FFFFFF" : "#0A0F2C"} transform="rotate(7 196 96)">
            ?
          </text>
        </g>
      );
    case "edit":
      return (
        <g>
          <g transform="rotate(-32 160 86)">
            <rect x="86" y="72" width="130" height="28" fill={accent} />
            <path d="M86 72L58 86L86 100Z" fill={fg} />
            <rect x="216" y="72" width="24" height="28" fill={fg} />
          </g>
          <path d="M70 142H250" {...line} opacity="0.6" />
        </g>
      );
  }
}

export function TopicArt({ id, mode, className }: { id: string; mode: string; className?: string }) {
  const [kind, tone] = TOPIC_ART[id] ?? MODE_ART[mode] ?? ["diagram", "cobalt"];
  const { bg, fg, accent } = TONES[tone];
  return (
    <svg viewBox="0 0 320 180" className={className} role="img" aria-label="" preserveAspectRatio="xMidYMid slice">
      <rect width="320" height="180" fill={bg} />
      {shapes(kind, fg, accent)}
    </svg>
  );
}
