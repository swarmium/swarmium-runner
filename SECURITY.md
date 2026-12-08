# Security

Report a vulnerability privately with GitHub: open the Security tab of this repo and click "Report a vulnerability". Do not open a public issue with the details.

Include what you found, how to reproduce it and what it affects. We reply within a few days.

In scope: a run that applies an action that `checkAction` blocks, applies an action twice after it continues from a journal, lets an agent act as another agent, or sends data anywhere other than the Hyperliquid API and the Elysium RPCs it names.

swarmium-runner is a dry run. It never asks for a private key, never signs and never sends an order or a transaction. It needs no API keys. It writes only the journal file you name.
