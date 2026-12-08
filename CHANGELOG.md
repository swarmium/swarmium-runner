# Changelog

## v0.2.0

- `builtinAgents`: the built-in agent for each role. `demoAgents` stays as an alias, so code for v0.1.0 still works.
- The CLI help names the built-in agents.

## v0.1.0

- `runSwarm`: agents act in spec order on one shared state, each action goes through `checkAction` from swarmium-spec, orders that need approval go to an `approve` callback, nothing is sent.
- JSONL journal: a run continues from it, applies each action once, and skips the rest of an unfinished round.
- Example agents for each role (`demoAgents`) and the `swarmium-runner` CLI with an approval question for each order.
