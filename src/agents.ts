import type { Spec } from "swarmium-spec";

import type { AgentFn } from "./run.js";

type Plan = { market: string; side: "buy" | "sell"; sizeUsd: number };

// Built-in agents, one per role. They show how a swarm works together. They are not a trading strategy.
const byRole: Record<string, AgentFn> = {
  Scout: ({ market }) => [{ kind: "note", key: "mids", value: market.mids }],
  Planner: ({ spec, state }) => {
    const m = spec.controls.markets.find((x) => !state.positions[x.toUpperCase()]);
    return m ? [{ kind: "note", key: "plan", value: { market: m, side: "buy", sizeUsd: spec.controls.maxPositionUsd / 10 } satisfies Plan }] : [];
  },
  Executor: ({ state }) => {
    const p = state.notes.plan as Plan | undefined;
    return p && !state.positions[p.market.toUpperCase()] ? [{ kind: "order", ...p }] : [];
  },
  Risk: ({ spec, state }) => (state.lossTodayUsd >= spec.controls.dailyLossUsd ? [{ kind: "stop", reason: "daily loss limit" }] : []),
};

/** Agent name → built-in agent for its role. Other roles do nothing. */
export const builtinAgents = (spec: Spec): Record<string, AgentFn> => Object.fromEntries(spec.agents.map((a) => [a.name, byRole[a.role] ?? (() => [])]));

/** @deprecated Use builtinAgents. Kept so that code written for v0.1.0 still works. */
export const demoAgents = builtinAgents;
