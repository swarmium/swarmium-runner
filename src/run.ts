import { applyAction, assertSpec, checkAction, emptyState, newRound, readChain, readMids, type Action, type Decision, type Spec, type State } from "swarmium-spec";

/** An action without the agent field: the runner fills in the name, so an agent cannot act as another agent. */
export type Intent = Action extends infer A ? (A extends Action ? Omit<A, "agent"> : never) : never;
export type Market = { mids: Record<string, number>; block: number };
export type View = { round: number; spec: Spec; state: State; market: Market };
export type AgentFn = (view: View) => Intent[] | void | Promise<Intent[] | void>;

export type Entry =
  | { t: string; round: number; agent: string; action: Action; decision: Decision; applied: boolean; dryRun: true }
  | { t: string; round: number; agent: string; error: string };

export type RunOptions = {
  spec: unknown;
  /** Agent name in the spec → its code. */
  agents: Record<string, AgentFn>;
  /** Rounds to run in this call. Default 1. */
  rounds?: number;
  /** JSONL file. Each step is added to it. If it exists, the run continues from it. */
  journal?: string;
  /** Called for an order that needs approval. Default: no. */
  approve?: (action: Action, spec: Spec) => boolean | Promise<boolean>;
  /** Market data for one round. Default: Hyperliquid mids for the spec markets and the latest Elysium block. */
  read?: (spec: Spec) => Promise<Market>;
  /** Start state, for example { lossTodayUsd: 120 }. The journal adds its actions on top: pass the same value when you continue. */
  state?: Partial<State>;
  log?: (line: string) => void;
};

const liveRead = async (spec: Spec): Promise<Market> => {
  const [m, c] = await Promise.all([readMids(spec.controls.markets), readChain()]);
  if (m.missing.length) throw new Error(`No Hyperliquid price for ${m.missing.join(", ")}.`);
  return { mids: m.mids, block: c.block };
};

/** Rebuild the state from a journal: apply each applied action again, in order. */
export function replay(lines: string[], start: State = emptyState()): { state: State; lastRound: number } {
  let state = start;
  let lastRound = 0;
  for (const line of lines) {
    if (!line.trim()) continue;
    const e = JSON.parse(line) as Entry;
    lastRound = Math.max(lastRound, e.round);
    if ("applied" in e && e.applied) state = applyAction(state, e.action);
  }
  return { state, lastRound };
}

const say = (a: Action) => (a.kind === "order" ? `order ${a.side} ${a.sizeUsd} USD ${a.market}` : a.kind === "note" ? `note ${a.key}` : `stop${a.reason ? ` (${a.reason})` : ""}`);

/**
 * Run a swarm in dry run: each agent acts in spec order, each action goes through checkAction, allowed actions change
 * the shared state. Orders are never sent. A run that stops (crash, failed read) continues from its journal and never
 * applies an action twice; the rest of an unfinished round is skipped.
 */
export async function runSwarm(o: RunOptions) {
  const spec = assertSpec(o.spec);
  const missing = spec.agents.filter((a) => typeof o.agents[a.name] !== "function").map((a) => a.name);
  if (missing.length) throw new Error(`No code for agent ${missing.join(", ")}.`);
  const extra = Object.keys(o.agents).filter((n) => !spec.agents.some((a) => a.name === n));
  if (extra.length) throw new Error(`Agent ${extra.join(", ")} is not in the spec.`);

  const log = o.log ?? (() => {});
  const read = o.read ?? liveRead;
  const approve = o.approve ?? (() => false);
  const start: State = { ...emptyState(), ...o.state };
  // node:fs loads only for a journal file, so the runner also works in a browser.
  const fs = o.journal ? await import("node:fs") : null;
  const past = fs && o.journal && fs.existsSync(o.journal) ? fs.readFileSync(o.journal, "utf8").split("\n").filter((l) => l.trim()) : [];
  let { state, lastRound } = replay(past, start);
  if (past.length) log(`Continue from ${o.journal}: ${past.length} steps, last round ${lastRound}.`);

  const entries: Entry[] = [];
  const write = (e: Entry) => {
    entries.push(e);
    if (fs && o.journal) fs.appendFileSync(o.journal, `${JSON.stringify(e)}\n`);
  };

  const first = lastRound + 1;
  let ran = lastRound;
  const last = lastRound + (o.rounds ?? 1);
  for (let round = first; round <= last && !state.stopped; round++) {
    state = newRound(state);
    ran = round;
    const market = await read(spec);
    log(`Round ${round}, Elysium block ${market.block}.`);
    for (const a of spec.agents) {
      if (state.stopped) break;
      let intents: Intent[];
      try {
        intents = (await o.agents[a.name]({ round, spec, state: structuredClone(state), market })) ?? [];
        if (!Array.isArray(intents)) throw new Error("The agent must return an array of actions.");
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e);
        write({ t: new Date().toISOString(), round, agent: a.name, error });
        log(`  ${a.name}: error: ${error}`);
        continue;
      }
      for (const intent of intents) {
        let action = { ...(intent as object), agent: a.name } as Action;
        let decision = checkAction(spec, state, action);
        if (decision.verdict === "approve" && action.kind === "order" && (await approve(action, spec))) {
          action = { ...action, approved: true };
          decision = checkAction(spec, state, action);
        }
        const applied = decision.verdict === "allow";
        if (applied) state = applyAction(state, action);
        write({ t: new Date().toISOString(), round, agent: a.name, action, decision, applied, dryRun: true });
        log(`  ${a.name}: ${say(action)}: ${decision.verdict}${decision.reasons.length ? `. ${decision.reasons.join(" ")}` : ""}${applied && action.kind === "order" ? " (dry run, not sent)" : ""}`);
        if (state.stopped) break;
      }
    }
  }
  return { state, entries, lastRound: ran };
}
