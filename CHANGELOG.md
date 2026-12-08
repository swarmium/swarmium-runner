# Changelog

## v0.1.0

- `runSwarm`: agents act in spec order on one shared state, each action goes through `checkAction` from swarmium-spec, orders that need approval go to an `approve` callback, nothing is sent.
- JSONL journal: a run continues from it, applies each action once, and skips the rest of an unfinished round.
- Example agents for each role (`demoAgents`) and the `swarmium-runner` CLI with an approval question for each order.
