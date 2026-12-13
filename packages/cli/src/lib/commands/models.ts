import {
  PROVIDER_IDS,
  getActiveProviderId,
  getCatalogFor,
  getProvider,
  isNativeProvider,
  listProviders,
} from "@tokenrelay/models";
import { initModelCatalog } from "../model-catalog-init.js";

/**
 * `relay models`: every model the active provider serves, with prices, plus a
 * line saying how many the other provider carries. Loads each provider's live
 * list when its key is configured, else its bundled snapshot.
 */
export async function printModels(options: { home: string; json?: boolean }): Promise<void> {
  const active = getActiveProviderId();
  await Promise.all(
    [...new Set([...PROVIDER_IDS, active])].map((provider) =>
      initModelCatalog({ home: options.home, provider }),
    ),
  );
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
        `${getProvider(provider).label}: ${getCatalogFor(provider).selectable.length} models (relay models --provider ${provider})`,
    )
    .join("; ");
  process.stdout.write(
    `Provider: ${getProvider(active).label}  (default model: ${catalog.defaultModel.id})\n` +
      `  ${"model".padEnd(width)}  ${"in/1M".padStart(7)} ${"out/1M".padStart(7)}  name\n` +
      `${lines.join("\n")}\n` +
      (active === "aisa" ? "AIsa prices are estimates from aisa.one/models.\n" : "") +
      (isNativeProvider(active)
        ? ""
        : getProvider(active).modelsFormat === "openrouter"
          ? `Limits and prices are from ${getProvider(active).label}'s own model list.\n`
          : "Limits and prices are from models.dev.\n") +
      `Other providers: ${others}; ${listProviders().length - PROVIDER_IDS.length} more (relay providers)\n`,
  );
}

/**
 * `relay providers [search]`: every provider Token Relay can use, with the
 * variable its key is read from. A search term filters by id or name.
 */
export function printProviders(options: { search?: string | undefined; json?: boolean }): void {
  const wanted = options.search?.trim().toLowerCase();
  const rows = listProviders().filter(
    (provider) =>
      !wanted ||
      provider.id.toLowerCase().includes(wanted) ||
      provider.label.toLowerCase().includes(wanted),
  );
  if (options.json) {
    const payload = rows.map(({ id, label, baseUrl, keyEnv, source }) => ({
      id,
      name: label,
      baseUrl,
      keyEnv,
      source,
    }));
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    return;
  }
  if (rows.length === 0) {
    process.stdout.write(
      `No provider matches "${options.search}". Run \`relay providers\` for all.\n`,
    );
    return;
  }
  const width = Math.max(...rows.map((row) => row.id.length), 8);
  const nameWidth = Math.min(Math.max(...rows.map((row) => row.label.length), 4), 32);
  const lines = rows.map(
    (row) =>
      `  ${row.id.padEnd(width)}  ${row.label.slice(0, nameWidth).padEnd(nameWidth)}  ${row.keyEnv}`,
  );
  process.stdout.write(
    `${rows.length} provider${rows.length === 1 ? "" : "s"}${wanted ? ` matching "${options.search}"` : ""}\n` +
      `  ${"id".padEnd(width)}  ${"name".padEnd(nameWidth)}  key variable\n` +
      `${lines.join("\n")}\n` +
      "Set one up with: relay configure --provider <id>\n" +
      "Nebius, AIsa and TrustedRouter are the primary providers. Nebius and AIsa are tuned and tested; the rest come from models.dev and are not individually tested.\n",
  );
}
