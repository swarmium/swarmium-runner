# swarmium-runner

A dry run of an AI agent swarm with the controls of [swarmium-spec](https://docs.swarmium.io/sdk).

- **One shared state.** Agents act in spec order. Scouts and planners write notes, other agents read them.
- **Each action is checked.** Every action goes through `checkAction`: roles, markets, max position, daily loss limit, one agent per market per round, approval and the kill switch.
- **Journal.** Each step goes into a JSONL file. A run that stops (a crash or a failed read) continues from the journal and never applies an action twice.
- **Dry run.** Orders change the state of the run only. Nothing is sent to a chain or an exchange.

Prices come from the Hyperliquid info API, the block number from Elysium (chain 99901). No API keys.

## Install

```sh
npm install https://dapp.swarmium.io/sdk/swarmium-runner-0.1.0.tgz   # Node 20 or later, installs swarmium-spec too
```

## Try it

```sh
npx swarmium-runner node_modules/swarmium-runner/examples/spec.json --rounds 2 --journal run.jsonl
```

```
Round 1, Elysium block 19852098.
  scout-1: note mids: allow
  plan-1: note plan: allow
  Approve exec-1: buy 500 USD BTC? [y/N] y
  exec-1: order buy 500 USD BTC: allow (dry run, not sent)
Round 2, Elysium block 19852099.
  ...
Positions (USD): {"BTC":500,"ETH":500}
Dry run: no order was sent.
```

Run the same command again to continue from `run.jsonl`. Use `--yes` to approve each order, and `--loss-today 500` to see the Risk agent stop the swarm.

The example agents show the flow. They are not a trading strategy.

## Your own agents

```ts
import { runSwarm, type AgentFn } from "swarmium-runner";

const scout: AgentFn = ({ market }) => [{ kind: "note", key: "mids", value: market.mids }];
const exec: AgentFn = ({ state }) => (state.notes.signal === "long" ? [{ kind: "order", market: "BTC", side: "buy", sizeUsd: 250 }] : []);

const r = await runSwarm({
  spec,                                   // swarm spec v0, checked first
  agents: { "scout-1": scout, "exec-1": exec /* one function for each agent in the spec */ },
  rounds: 10,
  journal: "run.jsonl",
  approve: async (order) => askAHuman(order), // default: no
  state: { lossTodayUsd: 0 },             // pass the same value when you continue
});
```

An agent gets `{ round, spec, state, market }` and returns a list of actions: `note`, `order` or `stop`. The runner fills in the agent name, so an agent cannot act as another agent. An agent that throws is recorded in the journal, and the round goes on.

## Status

This is a dry run of the coordination flow. The Swarmium execution layer, which sends orders to Hyperliquid markets and transactions to Elysium, is in progress.

## Develop

```sh
pnpm install
pnpm typecheck && pnpm test
pnpm build
```

## License

Apache-2.0
