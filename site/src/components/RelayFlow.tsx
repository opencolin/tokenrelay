// "Any model. Any harness." diagram for the Token Relay page: models on the
// left (one list, whichever provider serves them), curved lines into the relay, curved lines out
// to every coding agent it launches. Drawn as one scalable SVG so it keeps its
// proportions at any width; on narrow screens the wrapper scrolls sideways.
// Logos live in /public/logos/relay (see the README there).

import type { Edition } from "../lib/edition";

type Mark = { logo: string; tile?: string } | { mono: string; tile: string };

type Model = Mark & { name: string; id: string; brand: string; isDefault?: boolean };

type Harness = Mark & { name: string; command: string; brand: string };

// Reached through AIsa (ids from aisa.one/models).
const AISA_MODELS: Model[] = [
  { logo: "openai", name: "GPT-6.2 Astra", id: "gpt-6.2-astra", brand: "OpenAI" },
  { logo: "claude", name: "Claude Fable 5.2", id: "claude-fable-5-2", brand: "Anthropic" },
  { logo: "gemini", name: "Gemini 4 Neon", id: "gemini-4-neon", brand: "Google" },
];

// Nebius Token Factory models shown in both editions.
const NEBIUS_MODELS: Model[] = [
  { logo: "zai", name: "GLM-5.4", id: "zai-org/GLM-5.4", brand: "Z.ai", isDefault: true },
  { logo: "kimi", name: "Kimi K3.1 Pro", id: "moonshotai/Kimi-K3.1-Pro", brand: "Moonshot AI" },
  {
    logo: "deepseek",
    name: "DeepSeek V4 Pro",
    id: "deepseek-ai/DeepSeek-V4-Pro-0813",
    brand: "DeepSeek",
  },
  { logo: "qwen", name: "Qwen3.8 27B", id: "Qwen/Qwen3.8-27B", brand: "Qwen" },
  { logo: "minimax", name: "MiniMax M3", id: "MiniMaxAI/MiniMax-M3", brand: "MiniMax" },
  {
    logo: "nvidia",
    name: "Nemotron 3 Ultra 550B",
    id: "nvidia/Nemotron-3-Ultra-550b-a55b",
    brand: "NVIDIA",
  },
  {
    logo: "nousresearch",
    name: "Hermes 4 405B",
    id: "NousResearch/Hermes-4-405B",
    brand: "Nous Research",
  },
  { logo: "meta", name: "Muse Spark Open", id: "meta-models/muse-spark-open", brand: "Meta" },
];

// Shown only in the Nebius-only edition, in the slots the AIsa models take.
const NEBIUS_ONLY_MODELS: Model[] = [
  { logo: "openai", name: "gpt-oss-120b", id: "openai/gpt-oss-120b", brand: "OpenAI" },
  {
    logo: "reflection",
    tile: "#e4f0d4",
    name: "Reflection Beam 1.0",
    id: "reflection/beam",
    brand: "Reflection AI",
  },
  {
    mono: "TM",
    tile: "#f4f4f5",
    name: "Inkling 2 Small",
    id: "thinkingmachines/Inkling-2-Small",
    brand: "Thinking Machines",
  },
];

// The AIsa edition: one model per vendor (ids from aisa.one/models).
const AISA_EDITION_MODELS: Model[] = [
  { logo: "qwen", name: "Qwen4 Max", id: "qwen4-max", brand: "Qwen", isDefault: true },
  ...AISA_MODELS,
  { logo: "zai", name: "GLM 5.3", id: "glm-5.3", brand: "Z.ai" },
  { logo: "deepseek", name: "DeepSeek V4 Pro", id: "deepseek-v4-pro-0813", brand: "DeepSeek" },
  { logo: "kimi", name: "Kimi K3", id: "kimi-k3", brand: "Moonshot AI" },
  { logo: "minimax", name: "MiniMax M3", id: "MiniMax-M3", brand: "MiniMax" },
  { mono: "xAI", tile: "#f4f4f5", name: "Grok 4.7", id: "grok-4.7", brand: "xAI" },
];

// The TrustedRouter edition (ids from api.trustedrouter.com/v1/models).
const TRUSTED_EDITION_MODELS: Model[] = [
  {
    mono: "TR",
    tile: "#f4f4f5",
    name: "TrustedRouter Auto",
    id: "trustedrouter/auto",
    brand: "TrustedRouter",
    isDefault: true,
  },
  {
    logo: "claude",
    name: "Claude Fable 5.2",
    id: "anthropic/claude-fable-5.2",
    brand: "Anthropic",
  },
  { logo: "openai", name: "GPT-6.2 Astra", id: "openai/gpt-6.2-astra", brand: "OpenAI" },
  { logo: "gemini", name: "Gemini 4 Neon", id: "google/gemini-4-neon", brand: "Google" },
  { logo: "zai", name: "GLM 5.4", id: "z-ai/glm-5.4", brand: "Z.ai" },
  { logo: "kimi", name: "Kimi K3.1 Pro", id: "moonshotai/kimi-k3.1-pro", brand: "Moonshot AI" },
  { logo: "deepseek", name: "DeepSeek V4 Pro", id: "deepseek/deepseek-v4-pro", brand: "DeepSeek" },
  { logo: "qwen", name: "Qwen4 Max", id: "qwen/qwen4-max", brand: "Qwen" },
  { logo: "minimax", name: "MiniMax M3", id: "minimax/minimax-m3", brand: "MiniMax" },
];

// One list per edition. The "any" list does not say which provider serves
// which model.
const MODELS: Model[] = [...AISA_MODELS, ...NEBIUS_MODELS];
const EDITION_MODELS: Readonly<Record<Edition, Model[]>> = {
  // No default badge here: which model is the default depends on the provider.
  any: MODELS.map(({ isDefault: _isDefault, ...model }) => model as Model),
  nebius: [...NEBIUS_MODELS, ...NEBIUS_ONLY_MODELS],
  aisa: AISA_EDITION_MODELS,
  trusted: TRUSTED_EDITION_MODELS,
};

const CREDIT: Readonly<Record<Edition, string>> = {
  any: "Open source · MIT",
  nebius: "Nebius Token Factory · MIT",
  aisa: "Token Relay · open source · MIT",
  trusted: "Token Relay · open source · MIT",
};

const HARNESSES: Harness[] = [
  { logo: "claudecode", name: "Claude Code", command: "reclaude", brand: "Claude Code" },
  { logo: "codex", name: "Codex CLI", command: "recodex", brand: "Codex" },
  { logo: "opencode", name: "OpenCode", command: "reopencode", brand: "OpenCode" },
  { mono: "π", tile: "#f4f4f5", name: "Pi Code", command: "repi", brand: "Pi Code" },
  { logo: "qwen", name: "Qwen Code", command: "relay qwen", brand: "Qwen" },
  { mono: "Cr", tile: "#ff6ad5", name: "Crush", command: "relay crush", brand: "Crush" },
  { logo: "goose", name: "Goose", command: "relay goose", brand: "Goose" },
  { logo: "kimi", name: "Kimi Code", command: "relay kimi", brand: "Kimi" },
  { logo: "githubcopilot", name: "Copilot CLI", command: "relay copilot", brand: "GitHub Copilot" },
  { logo: "openai", name: "ChatGPT Desktop", command: "relay chatgpt · alpha", brand: "OpenAI" },
];

// Geometry, in viewBox units.
const W = 1400;
const CARD_W = 310;
const CARD_H = 60;
const PITCH = 72;
const TOP = 64;
const LEFT_X = 24;
const RIGHT_X = W - 24 - CARD_W;
const HUB_W = 320;
const HUB_H = 212;
const HUB_X = (W - HUB_W) / 2;

const LIME = "#c6f135";
const CYAN = "#5ce1e6";
const MONO = "var(--font-mono)";

// Everything that depends on how many models the edition shows. Both columns
// are centered on the hub, and the taller one sets the height.
function layoutFor(modelCount: number) {
  const rows = Math.max(modelCount, HARNESSES.length);
  const H = TOP + (rows - 1) * PITCH + CARD_H + 24;
  const HUB_CY = TOP + CARD_H / 2 + ((rows - 1) * PITCH) / 2;
  const HUB_Y = HUB_CY - HUB_H / 2;
  const columnTop = (count: number) => HUB_CY - CARD_H / 2 - ((count - 1) * PITCH) / 2;
  const modelY = (i: number) => columnTop(modelCount) + i * PITCH;
  const harnessY = (i: number) => columnTop(HARNESSES.length) + i * PITCH;
  const fan = (i: number, n: number, step: number) => HUB_CY + (i - (n - 1) / 2) * step;
  const leftPaths = Array.from({ length: modelCount }, (_, i) => {
    const x0 = LEFT_X + CARD_W;
    const y0 = modelY(i) + CARD_H / 2;
    const y1 = fan(i, modelCount, 11);
    return `M ${x0} ${y0} C ${x0 + 120} ${y0}, ${HUB_X - 120} ${y1}, ${HUB_X} ${y1}`;
  });
  const rightPaths = HARNESSES.map((_, i) => {
    const x0 = HUB_X + HUB_W;
    const y0 = fan(i, HARNESSES.length, 12);
    const y1 = harnessY(i) + CARD_H / 2;
    return `M ${x0} ${y0} C ${x0 + 120} ${y0}, ${RIGHT_X - 120} ${y1}, ${RIGHT_X} ${y1}`;
  });
  return { H, HUB_Y, modelY, harnessY, leftPaths, rightPaths };
}

const labelFor = (models: Model[]) =>
  `Diagram: ${models.length} models (${models.map((m) => m.name).join(", ")}) flow through Token Relay to ${HARNESSES.length} coding agents (${HARNESSES.map((h) => h.name).join(", ")}).`;

function Tile({
  mark,
  x,
  y,
  brand,
}: Readonly<{ mark: Mark; x: number; y: number; brand: string }>) {
  const fill = mark.tile ?? "#1a2230";
  return (
    <g>
      <rect x={x} y={y} width={36} height={36} rx={9} fill={fill} stroke="#2a3646" />
      {"logo" in mark ? (
        <image href={`/logos/relay/${mark.logo}.svg`} x={x + 7} y={y + 7} width={22} height={22}>
          <title>{brand}</title>
        </image>
      ) : (
        <text
          x={x + 18}
          y={y + 23.5}
          textAnchor="middle"
          fontSize={14}
          fontWeight={700}
          fill="#0b1120"
        >
          {mark.mono}
        </text>
      )}
    </g>
  );
}

function Card({
  x,
  y,
  mark,
  brand,
  title,
  sub,
  isDefault,
}: Readonly<{
  x: number;
  y: number;
  mark: Mark;
  brand: string;
  title: string;
  sub: string;
  isDefault?: boolean;
}>) {
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={CARD_W}
        height={CARD_H}
        rx={13}
        fill="#121821"
        stroke={isDefault ? "#4a5a1f" : "#243040"}
      />
      <Tile mark={mark} x={x + 12} y={y + 12} brand={brand} />
      <text x={x + 60} y={y + 26} fontSize={15} fontWeight={600} fill="#e9edf6">
        {title}
      </text>
      {isDefault ? (
        <g>
          <rect
            x={x + 60 + title.length * 8.6 + 8}
            y={y + 13}
            width={58}
            height={17}
            rx={8.5}
            fill={LIME}
          />
          <text
            x={x + 60 + title.length * 8.6 + 37}
            y={y + 25}
            textAnchor="middle"
            fontSize={9.5}
            fontWeight={700}
            letterSpacing="0.08em"
            fill="#0a0f1e"
          >
            DEFAULT
          </text>
        </g>
      ) : null}
      <text x={x + 60} y={y + 45} fontSize={11} fill="#9fa9c3" style={{ fontFamily: MONO }}>
        {sub}
      </text>
    </g>
  );
}

export function RelayFlow({ edition = "any" }: Readonly<{ edition?: Edition }>) {
  const models = EDITION_MODELS[edition];
  const { H, HUB_Y, modelY, harnessY, leftPaths, rightPaths } = layoutFor(models.length);
  return (
    <div className="mt-7 overflow-x-auto rounded-2xl border border-line-strong bg-[#0a0e13]">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={labelFor(models)}
        className="block h-auto w-full min-w-[880px]"
      >
        <style>{`
          .relay-flow-dash { stroke-dasharray: 3 21; animation: relay-flow 1.4s linear infinite; }
          @keyframes relay-flow { to { stroke-dashoffset: -48; } }
          @media (prefers-reduced-motion: reduce) { .relay-flow-dash { animation: none; display: none; } }
        `}</style>
        <defs>
          <filter id="relay-hub-glow" x="-40%" y="-60%" width="180%" height="220%">
            <feGaussianBlur stdDeviation="28" />
          </filter>
        </defs>

        {/* column labels */}
        <text
          x={LEFT_X}
          y={36}
          fontSize={11.5}
          fontWeight={600}
          letterSpacing="0.14em"
          fill="#9fa9c3"
        >
          MODELS
        </text>
        <text
          x={RIGHT_X + CARD_W}
          y={36}
          textAnchor="end"
          fontSize={11.5}
          fontWeight={600}
          letterSpacing="0.14em"
          fill="#9fa9c3"
        >
          HARNESSES · YOUR CODING AGENTS
        </text>

        {/* lines */}
        <g fill="none" strokeLinecap="round">
          {leftPaths.map((d) => (
            <path key={d} d={d} stroke={LIME} strokeOpacity={0.28} strokeWidth={2} />
          ))}
          {rightPaths.map((d) => (
            <path key={d} d={d} stroke={CYAN} strokeOpacity={0.28} strokeWidth={2} />
          ))}
          {leftPaths.map((d) => (
            <path key={`f${d}`} className="relay-flow-dash" d={d} stroke={LIME} strokeWidth={2.5} />
          ))}
          {rightPaths.map((d) => (
            <path key={`f${d}`} className="relay-flow-dash" d={d} stroke={CYAN} strokeWidth={2.5} />
          ))}
        </g>
        {models.map((m, i) => (
          <circle key={m.id} cx={LEFT_X + CARD_W} cy={modelY(i) + CARD_H / 2} r={4} fill={LIME} />
        ))}
        {HARNESSES.map((h, i) => (
          <circle key={h.name} cx={RIGHT_X} cy={harnessY(i) + CARD_H / 2} r={4} fill={CYAN} />
        ))}

        {/* cards */}
        {models.map((m, i) => (
          <Card
            key={m.id}
            x={LEFT_X}
            y={modelY(i)}
            mark={m}
            brand={m.brand}
            title={m.name}
            sub={m.id}
            isDefault={m.isDefault}
          />
        ))}
        {HARNESSES.map((h, i) => (
          <Card
            key={h.name}
            x={RIGHT_X}
            y={harnessY(i)}
            mark={h}
            brand={h.brand}
            title={h.name}
            sub={`$ ${h.command}`}
          />
        ))}

        {/* hub */}
        <rect
          x={HUB_X + 20}
          y={HUB_Y + 20}
          width={HUB_W - 40}
          height={HUB_H - 40}
          rx={26}
          fill={LIME}
          opacity={0.22}
          filter="url(#relay-hub-glow)"
        />
        <rect
          x={HUB_X}
          y={HUB_Y}
          width={HUB_W}
          height={HUB_H}
          rx={26}
          fill="#10160b"
          stroke={LIME}
          strokeWidth={2}
        />
        {edition === "aisa" ? (
          // AIsa's own wordmark (white, 176x60) in place of the relay mark and name
          <image
            href="/logos/aisa-white.svg"
            x={W / 2 - 110}
            y={HUB_Y + 40}
            width={220}
            height={75}
          >
            <title>AIsa</title>
          </image>
        ) : (
          <>
            <rect x={W / 2 - 26} y={HUB_Y + 26} width={52} height={52} rx={15} fill={LIME} />
            <g
              transform={`translate(${W / 2 - 15} ${HUB_Y + 37}) scale(1.25)`}
              fill="none"
              stroke="#0a0f1e"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 7h13" />
              <path d="M13 3l4 4-4 4" />
              <path d="M21 17H8" />
              <path d="M11 13l-4 4 4 4" />
            </g>
            <text
              x={W / 2}
              y={HUB_Y + 120}
              textAnchor="middle"
              fontSize={30}
              fontWeight={700}
              letterSpacing="-0.01em"
              fill="#e9edf6"
            >
              Token Relay
            </text>
          </>
        )}
        {edition === "nebius" ? (
          <image href="/logos/nebius.svg" x={W / 2 - 93} y={HUB_Y + 136} width={14} height={14} />
        ) : null}
        <text
          x={edition === "nebius" ? W / 2 - 73 : W / 2}
          y={HUB_Y + 148}
          textAnchor={edition === "nebius" ? "start" : "middle"}
          fontSize={13}
          fill="#b4bdc9"
        >
          {CREDIT[edition]}
        </text>
        <text
          x={W / 2}
          y={HUB_Y + 178}
          textAnchor="middle"
          fontSize={11.5}
          fill={LIME}
          style={{ fontFamily: MONO }}
        >
          Anthropic · Responses → chat/completions
        </text>
      </svg>
    </div>
  );
}
