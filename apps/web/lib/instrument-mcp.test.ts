/**
 * Every MCP call an instrument prints, for every example, is sent to the real
 * server. The server ignores an argument it does not know, so each one is
 * first looked up in the schema the server publishes; then the call itself
 * has to be accepted and answered. The server is the local one, whose data on
 * disk reaches the ancient examples.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Engine } from "caelus";
import { embeddedData } from "caelus/data-embedded";
import { buildServer } from "caelus-mcp";
import { ECLIPSE_EXAMPLES, eclipseCode, searchEclipses } from "caelus-widgets/eclipses";
import { VISIBILITY_EXAMPLES, firstEvent, searchVisibility, visibilityCode } from "caelus-widgets/first-visibility";
import { STABILITY_EXAMPLES, stabilityCode } from "caelus-widgets/chart-stability";
import { SKY_EXAMPLES, skyCode } from "caelus-widgets/sky-dating";
import { FIELD_VERIFIER_EXAMPLES, fieldVerifierCode, type FieldVerifierMode } from "caelus-widgets/field-verifier";
import { ALMANAC_EXAMPLES, almanacCodeBundle, buildAlmanacEngine, computeAlmanacSnapshot, getWorldAlmanacPreset } from "./planetory-almanac";

interface Schema { properties?: Record<string, Schema>; required?: string[]; items?: Schema; anyOf?: Schema[]; additionalProperties?: unknown }

let checks = 0;
let failures = 0;
function ok(cond: boolean, what: string): void {
  checks++;
  if (!cond) { failures++; console.error(`FAIL ${what}`); }
}

/** The arguments a schema has no name for, by path. */
function unknownKeys(value: unknown, schema: Schema, path = ""): string[] {
  if (Array.isArray(value)) return value.flatMap((v, i) => (schema.items ? unknownKeys(v, schema.items, `${path}[${i}]`) : []));
  if (!value || typeof value !== "object") return [];
  const shapes = [schema, ...(schema.anyOf ?? [])].filter((s) => s.properties);
  // A free-form map has no names to check against.
  if (shapes.length === 0) return [];
  return Object.entries(value).flatMap(([k, v]) => {
    const found = shapes.find((s) => s.properties![k]);
    return found ? unknownKeys(v, found.properties![k], `${path}.${k}`) : [`${path}.${k}`];
  });
}

const engine = new Engine(embeddedData);
const calls: Array<{ name: string; mcp: string | undefined }> = [];
for (const e of ECLIPSE_EXAMPLES) {
  const { rows } = await searchEclipses(engine, e.query);
  calls.push({ name: `eclipses ${e.id}`, mcp: eclipseCode(e.query, rows, null).mcp });
}
for (const e of VISIBILITY_EXAMPLES) {
  const found = await searchVisibility(engine, e.query);
  const ev = firstEvent(e.query, found.events);
  calls.push({ name: `first-visibility ${e.id}`, mcp: visibilityCode(e.query, found, ev).mcp });
}
for (const e of STABILITY_EXAMPLES) calls.push({ name: `uncertain-time ${e.id}`, mcp: stabilityCode(e.query, null).mcp });
for (const e of SKY_EXAMPLES) calls.push({ name: `sky-dating ${e.id}`, mcp: skyCode(e.query, null).mcp });
for (const e of FIELD_VERIFIER_EXAMPLES) {
  for (const mode of ["verify", "chronolocate", "geolocate"] as FieldVerifierMode[]) {
    calls.push({ name: `field-verifier ${e.id} ${mode}`, mcp: fieldVerifierCode({ ...e.query, mode }, null).mcp });
  }
}

const [a, b] = InMemoryTransport.createLinkedPair();
const client = new Client({ name: "instrument-test", version: "1" });
await Promise.all([buildServer().connect(a), client.connect(b)]);
const tools = new Map((await client.listTools()).tools.map((t) => [t.name, t.inputSchema as Schema]));

ok(unknownKeys({ nope: 1 }, { properties: { yes: {} } }).join() === ".nope", "an unknown argument is caught");
for (const { name, mcp } of calls) {
  if (!mcp) { ok(false, `${name} prints an MCP call`); continue; }
  const call = JSON.parse(mcp) as { tool: string; arguments: Record<string, unknown> };
  const schema = tools.get(call.tool);
  ok(!!schema, `${name}: the server has the tool ${call.tool}`);
  if (!schema) continue;
  ok(unknownKeys(call.arguments, schema).length === 0, `${name}: ${call.tool} has no argument ${unknownKeys(call.arguments, schema).join(", ")}`);
  const r = await client.callTool({ name: call.tool, arguments: call.arguments }, undefined, { timeout: 120_000 });
  ok(!r.isError, `${name}: ${call.tool} answers: ${JSON.stringify(r.content).slice(0, 300)}`);
}

// The server has no tool for the almanac of a world, so its page shows none.
{
  const { world, lat, lonEast } = ALMANAC_EXAMPLES[0].query;
  const preset = getWorldAlmanacPreset(world);
  const code = almanacCodeBundle(preset, lat, lonEast, computeAlmanacSnapshot(buildAlmanacEngine(embeddedData, preset), preset, lat, lonEast));
  ok(!tools.has("world_almanac") && code.mcp === undefined, "World Almanac prints no MCP call");
}

await client.close();
console.log(`instrument MCP calls: ${calls.length} calls, ${checks} checks, ${failures} failures`);
if (failures) process.exit(1);
