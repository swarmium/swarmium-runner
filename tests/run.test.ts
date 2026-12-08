// Offline: market data comes from a fake read.
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { exampleSpec } from "swarmium-spec";
import { describe, expect, it } from "vitest";

import { builtinAgents, demoAgents, runSwarm, type AgentFn } from "../src/index.js";

const read = async () => ({ mids: { BTC: 100, ETH: 10 }, block: 7 });
const tmp = () => join(mkdtempSync(join(tmpdir(), "swarmium-runner-")), "run.jsonl");
const quiet: AgentFn = () => [];

describe("runSwarm", () => {
  it("built-in agents: scout, plan, approval, then the order goes in dry run", async () => {
    const asked: string[] = [];
    const r = await runSwarm({ spec: exampleSpec, agents: builtinAgents(exampleSpec), rounds: 2, read, approve: (a) => (asked.push(a.agent), true) });
    expect(r.state.positions).toEqual({ BTC: 500, ETH: 500 });
    expect(r.state.notes.mids).toEqual({ BTC: 100, ETH: 10 });
    expect(asked).toEqual(["exec-1", "exec-1"]);
    expect(r.lastRound).toBe(2);
    const orders = r.entries.filter((e) => "action" in e && e.action.kind === "order");
    expect(orders.every((e) => "dryRun" in e && e.dryRun && e.applied)).toBe(true);
  });

  it("no approval = the order is recorded, not applied", async () => {
    const r = await runSwarm({ spec: exampleSpec, agents: builtinAgents(exampleSpec), read });
    expect(r.state.positions).toEqual({});
    const o = r.entries.find((e) => "action" in e && e.action.kind === "order");
    expect(o && "decision" in o && o.decision.verdict).toBe("approve");
  });

  it("the runner sets the agent name: an agent cannot act as another agent", async () => {
    const spoof: AgentFn = () => [{ kind: "order", market: "BTC", side: "buy", sizeUsd: 1, agent: "exec-1" } as never];
    const r = await runSwarm({ spec: exampleSpec, agents: { ...builtinAgents(exampleSpec), "scout-1": spoof }, read });
    const e = r.entries[0];
    expect("action" in e && e.agent === "scout-1" && e.action.agent).toBe("scout-1");
    expect("decision" in e && e.decision.reasons).toEqual(["The Scout role cannot send orders."]);
  });

  it("Risk stops the swarm at the loss limit and the run ends", async () => {
    const r = await runSwarm({ spec: exampleSpec, agents: builtinAgents(exampleSpec), rounds: 5, read, approve: () => true, state: { lossTodayUsd: 500 } });
    expect(r.state.stopped).toBe(true);
    expect(r.lastRound).toBe(1);
    const decisions = r.entries.flatMap((e) => ("decision" in e ? [`${e.agent}:${e.decision.verdict}`] : []));
    expect(decisions).toEqual(["scout-1:allow", "plan-1:allow", "exec-1:block", "risk-1:allow"]);
  });

  it("an agent that throws is recorded and the round goes on", async () => {
    const r = await runSwarm({ spec: exampleSpec, agents: { ...builtinAgents(exampleSpec), "scout-1": () => { throw new Error("no data"); } }, read });
    expect(r.entries[0]).toMatchObject({ agent: "scout-1", error: "no data" });
    expect(r.entries.some((e) => e.agent === "plan-1")).toBe(true);
  });

  it("checks the spec and the agent list first", async () => {
    await expect(runSwarm({ spec: { version: 1 }, agents: {}, read })).rejects.toThrow(/^Invalid spec/);
    await expect(runSwarm({ spec: exampleSpec, agents: { "scout-1": quiet }, read })).rejects.toThrow("No code for agent plan-1, exec-1, risk-1.");
    await expect(runSwarm({ spec: exampleSpec, agents: { ...builtinAgents(exampleSpec), ghost: quiet }, read })).rejects.toThrow("Agent ghost is not in the spec.");
  });
});

describe("journal", () => {
  it("continues from the journal and never applies an action twice", async () => {
    const journal = tmp();
    const agents = builtinAgents(exampleSpec);
    await runSwarm({ spec: exampleSpec, agents, rounds: 1, read, journal, approve: () => true });
    const r = await runSwarm({ spec: exampleSpec, agents, rounds: 1, read, journal, approve: () => true });
    expect(r.entries.every((e) => e.round === 2)).toBe(true);
    expect(r.state.positions).toEqual({ BTC: 500, ETH: 500 });
    expect(readFileSync(journal, "utf8").trim().split("\n")).toHaveLength(6); // 3 steps a round: Risk has nothing to do
  });

  it("a failed read stops the run; the next run continues after the last round in the journal", async () => {
    const journal = tmp();
    const agents = builtinAgents(exampleSpec);
    let n = 0;
    const flaky = async () => {
      if (++n === 2) throw new Error("Hyperliquid is down");
      return read();
    };
    await expect(runSwarm({ spec: exampleSpec, agents, rounds: 3, read: flaky, journal, approve: () => true })).rejects.toThrow("Hyperliquid is down");
    const r = await runSwarm({ spec: exampleSpec, agents, rounds: 1, read, journal, approve: () => true });
    expect(r.lastRound).toBe(2);
    expect(r.state.positions).toEqual({ BTC: 500, ETH: 500 });
  });

  it("keeps the start state on resume, so the loss limit does not reset", async () => {
    const journal = tmp();
    writeFileSync(journal, "");
    const agents = builtinAgents(exampleSpec);
    await runSwarm({ spec: exampleSpec, agents, read, journal, approve: () => true, state: { lossTodayUsd: 500 } });
    const r = await runSwarm({ spec: exampleSpec, agents, read, journal, approve: () => true, state: { lossTodayUsd: 500 } });
    expect(r.state.stopped).toBe(true);
    expect(r.entries).toEqual([]);
  });
  it("keeps demoAgents as an alias of builtinAgents", () => expect(demoAgents).toBe(builtinAgents));
});
