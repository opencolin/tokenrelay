import { SNAPSHOT_CATALOG, type ModelDefinition } from "@tokenrelay/models";

/**
 * Every Nebius chat model that can drive a coding agent, rendered from the
 * same catalog the CLI ships as its offline fallback (the CLI itself fetches
 * the live list at startup, so a model Nebius adds works before the site
 * catches up).
 */
const models = SNAPSHOT_CATALOG.selectable;

function formatContext(tokens: number): string {
  return tokens >= 1_000_000
    ? `${Math.round(tokens / 1_048_576)}M`
    : `${Math.round(tokens / 1024)}K`;
}

function formatPrice(perMillion: number): string {
  return `$${perMillion.toFixed(2)}`;
}

function vendor(model: ModelDefinition): string {
  return model.id.split("/")[0] ?? "";
}

export function ModelsSection() {
  return (
    <div className="mt-7 overflow-x-auto rounded-2xl border border-line-strong bg-canvas">
      <table className="w-full min-w-[640px] text-left text-[13.5px]">
        <thead>
          <tr className="border-b border-line-strong text-[11.5px] font-semibold tracking-[0.06em] text-faint uppercase">
            <th className="px-5 py-3 font-semibold">Model</th>
            <th className="px-3 py-3 font-semibold">Context</th>
            <th className="px-3 py-3 font-semibold">Vision</th>
            <th className="px-3 py-3 text-right font-semibold">Input / 1M</th>
            <th className="px-5 py-3 text-right font-semibold">Output / 1M</th>
          </tr>
        </thead>
        <tbody>
          {models.map((m, i) => (
            <tr
              key={m.id}
              className={
                i === 0
                  ? "border-b border-line-strong bg-lime/[.06]"
                  : "border-b border-line-strong last:border-b-0"
              }
            >
              <td className="px-5 py-3">
                <div className="font-medium text-ink">
                  {m.name.replace(" · default", "")}
                  {i === 0 ? (
                    <span className="ml-2 rounded-full bg-lime/15 px-2 py-0.5 text-[11px] font-semibold text-lime">
                      recommended
                    </span>
                  ) : null}
                </div>
                <div className="mt-0.5 font-mono text-[12px] text-faint">
                  {vendor(m)}/<span className="text-muted">{m.id.slice(vendor(m).length + 1)}</span>
                </div>
              </td>
              <td className="px-3 py-3 font-mono text-muted tabular-nums">
                {formatContext(m.limit.context)}
              </td>
              <td className="px-3 py-3 text-muted">{m.attachment ? "Yes" : "–"}</td>
              <td className="px-3 py-3 text-right font-mono text-muted tabular-nums">
                {formatPrice(m.cost.input)}
              </td>
              <td className="px-5 py-3 text-right font-mono text-muted tabular-nums">
                {formatPrice(m.cost.output)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
