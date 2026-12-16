import type { ReactNode } from "react";
import { listProviders, primaryProviders } from "@tokenrelay/models";
import type { Edition } from "../lib/edition";
import { docsUrl } from "./SiteChrome";

/**
 * The three things the relay does beyond swapping the model: other providers,
 * cloud sandboxes and tools. Each section says only what ships on main; what
 * has not been run against a live key is said so on the page.
 *
 * Editions: "any" shows all three. "nebius" drops Providers (that page is
 * about Nebius only). "aisa" and "trusted" drop Providers and Sandboxes,
 * because a sandbox session runs its model on a Nebius key.
 */

// Providers beyond the primary three: the OpenAI-compatible ones from models.dev.
const MORE_PROVIDERS = listProviders().length - primaryProviders().length;

const isProviderEdition = (edition: Edition) => edition === "aisa" || edition === "trusted";

// Names as models.dev lists them; every id here is in the bundled provider list.
const MORE_PROVIDER_NAMES = [
  "OpenAI",
  "Groq",
  "OpenRouter",
  "DeepSeek",
  "Mistral",
  "Together AI",
  "Cerebras",
];

const SANDBOX_BACKENDS = [
  { name: "Luxor", note: "default" },
  { name: "Nebius Token Factory", note: "gated beta" },
  { name: "E2B" },
  { name: "Daytona" },
  { name: "Docker", note: "local" },
];

export const featureLinks = (edition: Edition) =>
  [
    edition === "any" ? { href: "#providers", label: "Providers" } : null,
    isProviderEdition(edition) ? null : { href: "#sandboxes", label: "Sandboxes" },
    { href: "#tools", label: "Tools" },
    edition === "any" ? { href: "#ixio", label: "Ixio" } : null,
    edition === "any" ? { href: "#events", label: "Events" } : null,
    edition === "any" ? { href: "#projects", label: "Projects" } : null,
  ].filter((l): l is { href: string; label: string } => l !== null);

export function FeatureSections({ edition }: Readonly<{ edition: Edition }>) {
  return (
    <>
      {edition === "any" ? <ProvidersSection /> : null}
      {isProviderEdition(edition) ? null : <SandboxesSection />}
      <ToolsSection />
      {edition === "any" ? <IxioSection /> : null}
    </>
  );
}

function ProvidersSection() {
  return (
    <section className="mt-20 scroll-mt-6" id="providers">
      <Eyebrow>Providers</Eyebrow>
      <Heading>Bring a key from the provider you already pay.</Heading>
      <Lede>
        Token Relay is not tied to one model host. Store a key per provider with{" "}
        <Code>relay configure --provider</Code>, switch for a single run with{" "}
        <Code>--provider</Code>, and keep several side by side.
      </Lede>
      <div className="mt-7 grid gap-3.5 lg:grid-cols-[1fr_1fr]">
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          <Card title="Nebius Token Factory" tag="default">
            The tuned path: GLM-5.4 by default, a live model catalog, and retries and context
            trimming written for it.
          </Card>
          <Card title="AIsa">
            Qwen4 Max by default, plus any AIsa chat model that speaks the Chat Completions API.
          </Card>
          <Card title="TrustedRouter">
            An OpenAI-compatible router. Starts on its automatic route, with its zero-data-retention
            route and every tool-calling model it lists one flag away.
          </Card>
          <div className="rounded-2xl border border-line-strong bg-canvas p-5 sm:col-span-2 lg:col-span-1 xl:col-span-2">
            <h3 className="text-[15px] font-semibold text-ink">
              {MORE_PROVIDERS} more from models.dev
            </h3>
            <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
              Any provider there that takes one API key at a fixed OpenAI-compatible URL.
            </p>
            <ul className="mt-4 flex flex-wrap gap-2">
              {MORE_PROVIDER_NAMES.map((name) => (
                <li
                  key={name}
                  className="rounded-lg border border-line-strong bg-code px-3 py-1.5 text-[13px] font-medium text-ink"
                >
                  {name}
                </li>
              ))}
              <li className="rounded-lg px-1 py-1.5 text-[13px] text-faint">and more</li>
            </ul>
          </div>
        </div>
        <Terminal
          lines={[
            ["relay providers", "list every provider id"],
            ["relay providers groq", "search by id or name"],
            ["relay configure --provider groq", "store the key, pick a model"],
            ["relay --provider groq claude", "use it for one run"],
            ["relay models --provider groq", "see what it serves"],
          ]}
        />
      </div>
      <Note>
        Nebius is the tuned and tested default. The models.dev providers share one code path and
        have not been run one by one against live keys. Providers that need an account in the URL or
        their own sign-in (Azure, Bedrock, Vertex) are not included yet.{" "}
        <DocsLink hash="providers">Provider docs</DocsLink>
      </Note>
    </section>
  );
}

function SandboxesSection() {
  return (
    <section className="mt-20 scroll-mt-6" id="sandboxes">
      <Eyebrow>Sandboxes · beta</Eyebrow>
      <Heading>Run the agent in a disposable cloud machine.</Heading>
      <Lede>
        Add <Code>--sandbox</Code> and the agent works inside a throwaway machine on your
        repository&apos;s pushed state, not on your laptop. Long or risky tasks stay off your
        machine.
      </Lede>
      <div className="mt-7 grid gap-3.5 md:grid-cols-3">
        <Card title="Hand off one task" command={'reclaude --sandbox -p "fix the tests"'}>
          The agent runs headless in a fresh sandbox against your pushed branch and reports back.
          Works with <Code>recodex --sandbox exec</Code> too.
        </Card>
        <Card title="A session you can leave" command="reclaude --sandbox luxor">
          Opens the agent in a kept sandbox. Detach with Ctrl-b d and it keeps working; run the same
          command to pick it up again.
        </Card>
        <Card title="One command" command="relay sandbox run -- make test">
          Run a single shell command in a sandbox, with <Code>--fetch</Code> to bring files back.
        </Card>
      </div>
      <div className="mt-3.5 rounded-2xl border border-line-strong bg-canvas p-5">
        <h3 className="text-[15px] font-semibold text-ink">Where the sandbox runs</h3>
        <ul className="mt-3 flex flex-wrap gap-2">
          {SANDBOX_BACKENDS.map((b) => (
            <li
              key={b.name}
              className="flex items-center gap-2 rounded-lg border border-line-strong bg-code px-3 py-1.5 text-[13px] font-medium text-ink"
            >
              {b.name}
              {b.note ? <span className="text-[12px] font-normal text-faint">{b.note}</span> : null}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[13.5px] leading-relaxed text-muted">
          Pick one with <Code>--provider</Code>. Luxor is the default because sign-up is open; it
          needs a <Code>LUXOR_API_KEY</Code>. Interactive sessions are on Luxor only.
        </p>
      </div>
      <Note>
        Beta. A sandbox session runs its model on your Nebius key, and a kept sandbox costs money
        while it runs. <DocsLink hash="sandboxing-beta">Sandbox docs</DocsLink>
      </Note>
    </section>
  );
}

function ToolsSection() {
  return (
    <section className="mt-20 scroll-mt-6" id="tools">
      <Eyebrow>Tools</Eyebrow>
      <Heading>Live web search in every agent.</Heading>
      <Lede>
        Most open models have no hosted search tool. Add a Tavily key once and the relay gives your
        agents the live web, for that run only.
      </Lede>
      <div className="mt-7 grid gap-3.5 md:grid-cols-3">
        <Card title="Native web search">
          Claude Code and Codex call their built-in <Code>web_search</Code> as usual. The relay
          answers it with real results and citations.
        </Card>
        <Card title="Search and extract tools">
          Claude Code, Codex and OpenCode also get Tavily&apos;s tool server, adding{" "}
          <Code>tavily_search</Code> and <Code>tavily_extract</Code>.
        </Card>
        <Card title="Nothing left behind">
          Tools are added through each agent&apos;s own per-run settings. Your config files are not
          edited and the key never appears on the command line.
        </Card>
      </div>
      <Note>
        The Tavily key is optional. Without one, a search returns a clear message instead of failing
        silently. <DocsLink hash="web-search">Web search docs</DocsLink>
      </Note>
    </section>
  );
}

function IxioSection() {
  return (
    <section className="mt-20 scroll-mt-6" id="ixio">
      <Eyebrow>Ixio · beta</Eyebrow>
      <Heading>A second engine, built on Magpie.</Heading>
      <Lede>
        Ixio is our fork of the open-source <Code>magpie</Code> gateway. Add the model plans you pay
        for once, then start Claude Code on any of them with one command. AIsa and TrustedRouter are
        built in, with AIsa&apos;s tools and a cloud-sandbox tool any agent can call. It runs beside
        Token Relay and beside Magpie itself, and keeps its files in <Code>~/.config/ixio</Code>.
      </Lede>
      <div className="mt-7 grid gap-3.5 md:grid-cols-2">
        <Card title="Install" command="curl -fsSL https://tokenrelay.sh/ixio/install.sh | sh">
          Command-line build for macOS and Linux. The installer checks the download against its
          published checksum.
        </Card>
        <Card title="Add a provider" command="ixio provider add aisa <key>">
          Also <Code>trustedrouter</Code>, Nebius and the other presets Magpie ships with.
        </Card>
        <Card title="Start Claude Code" command="ixio claude run">
          Starts Ixio&apos;s gateway if it isn&apos;t running, then opens Claude Code on your
          providers. Your own <Code>claude</Code> is left alone. Run <Code>ixio</Code> by itself for
          a screen that picks each agent&apos;s model; press g there to start Claude Code.
        </Card>
        <Card title="Sandbox tool" tag="on by default">
          Gives agents <Code>sandbox_run</Code>: one command in a throwaway Luxor, E2B, Daytona or
          Docker sandbox. Set a provider key such as <Code>LUXOR_API_KEY</Code>, or use local
          Docker.
        </Card>
      </div>
      <Note>
        Beta. Command line only, not code-signed, and it does not update itself: reinstall to get a
        newer build. It serves on port 3435, so Magpie can keep 3425. Sharing and the plugin market
        still use Magpie&apos;s own services.{" "}
        <a
          className="underline decoration-white/30 underline-offset-2 hover:decoration-white/70"
          href="https://github.com/opencolin/magpie/releases/tag/v0.1.0-ixio.3"
        >
          Release and source
        </a>
      </Note>
    </section>
  );
}

function Eyebrow({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <span className="inline-flex items-center gap-2 text-[12px] font-semibold tracking-[0.08em] text-violet uppercase">
      <span className="size-1.5 rounded-full bg-lime" />
      {children}
    </span>
  );
}

function Heading({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <h2 className="mt-3 max-w-[680px] text-[26px] font-semibold tracking-tight text-ink">
      {children}
    </h2>
  );
}

function Lede({ children }: Readonly<{ children: ReactNode }>) {
  return <p className="mt-3 max-w-[700px] text-[15px] leading-relaxed text-muted">{children}</p>;
}

function Note({ children }: Readonly<{ children: ReactNode }>) {
  return <p className="mt-4 max-w-[820px] text-[13px] leading-relaxed text-faint">{children}</p>;
}

function Code({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <code className="rounded bg-code px-1.5 py-0.5 font-mono text-[12.5px] text-ink">
      {children}
    </code>
  );
}

function DocsLink({ hash, children }: Readonly<{ hash: string; children: ReactNode }>) {
  return (
    <a
      className="font-medium whitespace-nowrap underline decoration-faint/40 underline-offset-2 transition hover:text-ink"
      href={`${docsUrl}#${hash}`}
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
    </a>
  );
}

function Card({
  title,
  tag,
  command,
  children,
}: Readonly<{ title: string; tag?: string; command?: string; children: ReactNode }>) {
  return (
    <div className="flex flex-col rounded-2xl border border-line-strong bg-canvas p-5">
      <h3 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
        {title}
        {tag ? (
          <span className="rounded-full bg-lime/15 px-2 py-0.5 text-[11px] font-semibold text-lime">
            {tag}
          </span>
        ) : null}
      </h3>
      <p className={`mt-2 text-[13.5px] leading-relaxed text-muted ${command ? "mb-4" : ""}`}>
        {children}
      </p>
      {command ? (
        <code className="mt-auto block overflow-x-auto rounded-lg bg-black/25 px-3 py-2.5 font-mono text-[12.5px] whitespace-nowrap text-white/85 ring-1 ring-white/[.06]">
          <span className="mr-2 text-lime select-none">$</span>
          {command}
        </code>
      ) : null}
    </div>
  );
}

function Terminal({ lines }: Readonly<{ lines: [command: string, comment: string][] }>) {
  return (
    <div className="rounded-2xl bg-black/25 p-5 ring-1 ring-white/[.06]">
      <div className="mb-4 flex gap-1.5" aria-hidden="true">
        <span className="size-2.5 rounded-full bg-white/15" />
        <span className="size-2.5 rounded-full bg-white/15" />
        <span className="size-2.5 rounded-full bg-white/15" />
      </div>
      <ul className="flex flex-col gap-3.5 font-mono text-[13px]">
        {lines.map(([command, comment]) => (
          <li key={command}>
            <div className="text-faint"># {comment}</div>
            <div className="mt-0.5 overflow-x-auto whitespace-nowrap text-white/90">
              <span className="mr-2 text-lime select-none">$</span>
              {command}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
