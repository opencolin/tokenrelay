import { PROVIDERS, PROVIDER_IDS, getActiveProviderId, getCatalogFor } from "@tokenrelay/models";
import { initModelCatalog } from "../model-catalog-init.js";

/**
 * `relay models`: every model the active provider serves, with prices, plus a
 * line saying how many the other provider carries. Loads each provider's live
 * list when its key is configured, else its bundled snapshot.
 */
export async function printModels(options: { home: string; json?: boolean }): Promise<void> {
  await Promise.all(
    PROVIDER_IDS.map((provider) => initModelCatalog({ home: options.home, provider })),
  );
  const active = getActiveProviderId();
  const catalog = getCatalogFor(active);
  const rows = catalog.selectable.map((model) => ({
    id: model.id,
    name: model.name,
    provider: active,
    input: model.cost.input,
    output: model.cost.output,
  }));
  if (options.json) {
    const payload = { provider: active, default: catalog.defaultModel.id, models: rows };
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    return;
  }
  const width = Math.max(...rows.map((row) => row.id.length), 5);
  const money = (value: number) => (value > 0 ? `$${value.toFixed(2)}` : "-");
  const lines = rows.map(
    (row) =>
      `  ${row.id.padEnd(width)}  ${money(row.input).padStart(7)} ${money(row.output).padStart(7)}  ${row.name}`,
  );
  const others = PROVIDER_IDS.filter((provider) => provider !== active)
    .map(
      (provider) =>
        `${PROVIDERS[provider].label}: ${getCatalogFor(provider).selectable.length} models (relay models --provider ${provider})`,
    )
    .join("; ");
  process.stdout.write(
    `Provider: ${PROVIDERS[active].label}  (default model: ${catalog.defaultModel.id})\n` +
      `  ${"model".padEnd(width)}  ${"in/1M".padStart(7)} ${"out/1M".padStart(7)}  name\n` +
      `${lines.join("\n")}\n` +
      (active === "aisa" ? "AIsa prices are estimates from aisa.one/models.\n" : "") +
      `Other providers: ${others}\n`,
  );
}
