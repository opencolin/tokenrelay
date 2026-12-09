import { ArrowUpRight, freeCreditsUrl } from "./SiteChrome";

// Mirrors the Nebius AI Builder Program page (dev.nebius.com/builders). Update
// the amounts here when that page changes; partner offers are subject to the
// partners' own terms.
export const benefits = [
  {
    area: "Inference",
    title: "$25 Token Factory credit",
    body: "Millions of GLM-5.4 tokens for the agents Token Relay runs.",
  },
  {
    area: "Compute",
    title: "$25 AI Cloud credit",
    body: "GPUs at Spot prices: an H100 for up to a day, no card required.",
  },
  {
    area: "Web search",
    title: "$25 Tavily credit",
    body: "The live web search Token Relay gives your coding agent.",
  },
  {
    area: "Evaluation",
    title: "$50 Toloka credit",
    body: "Evaluate models on your own tasks, with human experts when needed.",
  },
  {
    area: "Certification",
    title: "Nebius certification for $1",
    body: "Learn agentic AI fundamentals and earn a badge and certificate.",
  },
  {
    area: "Learning",
    title: "Free hands-on agents course",
    body: "Build AI agents with open-source models and real developer tools.",
  },
];

export const steps = [
  { title: "Join", body: "Sign up free and say what you're building." },
  { title: "Claim credits", body: "Verify your email and pick the tools you want." },
  { title: "Build", body: "Start from cookbooks, blueprints and runnable examples." },
  { title: "Scale up", body: "Unlock more credits, distribution and the startup program." },
];

export function BuilderProgram() {
  return (
    <section
      id="builders"
      className="relative mt-20 overflow-hidden rounded-2xl bg-[linear-gradient(150deg,var(--color-surface)_0%,var(--color-surface-2)_100%)] px-8 py-10 ring-1 ring-lime/25 max-[520px]:px-5"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 left-1/2 size-64 -translate-x-1/2 rounded-full bg-lime/15 blur-3xl"
      />
      <div className="relative">
        <div className="text-center">
          <span className="inline-flex items-center gap-2 rounded-full bg-lime/[.12] px-3 py-1 text-[12px] font-semibold tracking-[0.08em] text-lime uppercase">
            Nebius AI Builder Program
          </span>
          <h2 className="mx-auto mt-4 max-w-[620px] text-balance text-[28px] font-semibold tracking-tight text-white">
            Free to join, with <span className="text-lime">$125 in credits</span> to start
          </h2>
          <p className="mx-auto mt-3 max-w-[580px] text-[15px] leading-relaxed text-white/65">
            Credits across the stack, runnable examples, office hours and a community of AI
            builders. Open to developers, researchers, students and founders.
          </p>
        </div>

        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {benefits.map((b) => (
            <div key={b.title} className="rounded-xl border border-white/10 bg-white/[.04] p-4">
              <span className="text-[11px] font-semibold tracking-[0.08em] text-lime/80 uppercase">
                {b.area}
              </span>
              <h3 className="mt-1.5 text-[15px] font-semibold text-white">{b.title}</h3>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-white/60">{b.body}</p>
            </div>
          ))}
        </div>

        <ol className="mt-8 grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <li key={s.title} className="flex gap-3">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-lime/15 font-mono text-[12px] font-semibold text-lime">
                {i + 1}
              </span>
              <span>
                <span className="block text-[14px] font-semibold text-white">{s.title}</span>
                <span className="mt-0.5 block text-[13px] leading-relaxed text-white/55">
                  {s.body}
                </span>
              </span>
            </li>
          ))}
        </ol>

        <div className="mt-8 flex flex-col items-center gap-3 text-center">
          <a
            href={freeCreditsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-lime px-5 py-2.5 text-[13.5px] font-semibold text-surface transition hover:brightness-[1.03] active:scale-[.98]"
          >
            Join the Builder Program
            <ArrowUpRight />
          </a>
          <p className="max-w-[560px] text-[12px] leading-relaxed text-white/40">
            Builders in Europe can also apply for compute grants and founder funding. Partner offers
            are subject to eligibility, availability and each partner's terms.
          </p>
        </div>
      </div>
    </section>
  );
}
