#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";

import { assertSpec, type Action } from "swarmium-spec";

import { builtinAgents, runSwarm, VERSION } from "./index.js";

const HELP = `swarmium-runner ${VERSION}: run a swarm spec with the built-in agents, in dry run.

  swarmium-runner <spec.json> [--rounds 3] [--journal run.jsonl] [--yes] [--loss-today 0]

  --rounds N        Rounds to run. Default 1.
  --journal FILE    Add each step to FILE (JSONL). If FILE exists, the run continues from it.
  --yes             Approve each order. Without it you get a question for each order (no answer = no).
  --loss-today USD  Loss today, for the daily loss limit. Default 0.

Orders are never sent. Prices come from Hyperliquid, the block from Elysium.`;

async function main(): Promise<number> {
  const { values: v, positionals } = parseArgs({
    allowPositionals: true,
    options: { rounds: { type: "string" }, journal: { type: "string" }, yes: { type: "boolean" }, "loss-today": { type: "string" }, help: { type: "boolean", short: "h" }, version: { type: "boolean", short: "v" } },
  });
  if (v.version) return process.stdout.write(`${VERSION}\n`), 0;
  if (v.help || !positionals[0]) return process.stdout.write(`${HELP}\n`), v.help ? 0 : 1;

  const rounds = Number(v.rounds ?? 1);
  const loss = Number(v["loss-today"] ?? 0);
  if (!Number.isInteger(rounds) || rounds < 1) throw new Error("Set --rounds to a whole number of 1 or more.");
  if (!Number.isFinite(loss) || loss < 0) throw new Error("Set --loss-today to a number of 0 or more.");

  let text: string;
  try {
    text = readFileSync(positionals[0], "utf8");
  } catch (e) {
    throw new Error(`Cannot read ${positionals[0]}: ${e instanceof Error ? e.message : String(e)}`);
  }
  const spec = assertSpec(JSON.parse(text));
  const ask = async (a: Action) => {
    if (v.yes) return true;
    if (!process.stdin.isTTY || a.kind !== "order") return false;
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question(`  Approve ${a.agent}: ${a.side} ${a.sizeUsd} USD ${a.market}? [y/N] `);
    rl.close();
    return /^y(es)?$/i.test(answer.trim());
  };

  const r = await runSwarm({ spec, agents: builtinAgents(spec), rounds, journal: v.journal, approve: ask, state: { lossTodayUsd: loss }, log: (l) => process.stdout.write(`${l}\n`) });
  process.stdout.write(`\nPositions (USD): ${JSON.stringify(r.state.positions)}${r.state.stopped ? ". The swarm is stopped." : ""}\nDry run: no order was sent.\n`);
  return 0;
}

main().then(
  (code) => process.exit(code),
  (e: unknown) => {
    process.stderr.write(`swarmium-runner: ${e instanceof Error ? e.message : String(e)}\n`);
    process.exit(1);
  },
);
