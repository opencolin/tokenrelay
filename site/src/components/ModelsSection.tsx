import {
  AISA_SNAPSHOT_CATALOG,
  SNAPSHOT_CATALOG,
  type ModelDefinition,
  type ProviderId,
} from "@tokenrelay/models";

/**
 * Every chat model of one provider that can drive a coding agent, rendered
 * from the same catalog the CLI ships as its offline fallback (the CLI itself
 * fetches the live list at startup, so a model the provider adds works before
 * the site catches up).
 *
 * AIsa's model list gives no context length or vision flag, so its table shows
 * ids and list prices only.
 */
const CATALOGS = { nebius: SNAPSHOT_CATALOG, aisa: AISA_SNAPSHOT_CATALOG };

function formatContext(tokens: number): string {
  return tokens >= 1_000_000
    ? `${Math.round(tokens / 1_048_576)}M`
    : `${Math.round(tokens / 1024)}K`;
}

function formatPrice(perMillion: number): string {
  return `$${perMillion.toFixed(2)}`;
}

function ModelId({ model }: Readonly<{ model: ModelDefinition }>) {
  const slash = model.id.indexOf("/");
  if (slash < 0) return <span className="text-muted">{model.id}</span>;
  return (
    <>
      {model.id.slice(0, slash)}/<span className="text-muted">{model.id.slice(slash + 1)}</span>
    </>
  );
}

const cleanName = (name: string) => name.replace(/ · (default|fast)$/, "");

export function ModelsSection({ provider = "nebius" }: Readonly<{ provider?: ProviderId }>) {
  const models = CATALOGS[provider].selectable;
  const specs = provider === "nebius";
  return (
    <div className="mt-7 overflow-x-auto rounded-2xl border border-line-strong bg-canvas">
      <table
        className={`w-full ${specs ? "min-w-[640px]" : "min-w-[480px]"} text-left text-[13.5px]`}
      >
        <thead>
          <tr className="border-b border-line-strong text-[11.5px] font-semibold tracking-[0.06em] text-faint uppercase">
            <th className="px-5 py-3 font-semibold">Model</th>
            {specs ? (
              <>
                <th className="px-3 py-3 font-semibold">Context</th>
                <th className="px-3 py-3 font-semibold">Vision</th>
              </>
            ) : null}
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
                  {cleanName(m.name)}
                  {i === 0 ? (
                    <span className="ml-2 rounded-full bg-lime/15 px-2 py-0.5 text-[11px] font-semibold text-lime">
                      recommended
                    </span>
                  ) : null}
                </div>
                <div className="mt-0.5 font-mono text-[12px] text-faint">
                  <ModelId model={m} />
                </div>
              </td>
              {specs ? (
                <>
                  <td className="px-3 py-3 font-mono text-muted tabular-nums">
                    {formatContext(m.limit.context)}
                  </td>
                  <td className="px-3 py-3 text-muted">{m.attachment ? "Yes" : "–"}</td>
                </>
              ) : null}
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
