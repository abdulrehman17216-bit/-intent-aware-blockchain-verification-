# Intent-Aware Blockchain Transaction Verification

A working **local Ethereum-compatible implementation** of intent-aware verification. It deploys Solidity contracts, mines signed attestations and guarded token transfers on an actual EVM development chain, and shows receipts and balance changes in a browser. Use the included test token only. No mainnet, real funds, RPC credentials, or external wallet are needed or supported.

## Objective and features

A user can declare a recipient, asset, and spending cap before execution. The application decodes the proposed token call, previews balance effects against local chain state, scores it using policy and a trained synthetic logistic model, and presents an explainable ALLOW, STEP-UP, or BLOCK. Four of seven local verifier identities attest by default. The guard executes only the authorized, unexpired call, and STEP-UP also requires a separate guardian account. Governance changes use two of three local committee accounts and a time delay. Intent and model hashes, verdicts, and receipts are auditable; raw intent text is not placed on-chain.

## Requirements and run instructions

Install Node.js 20 or later with npm. From the extracted ZIP or cloned repository:

```sh
npm ci
npm run compile
npm test
npm start
```

Open **http://127.0.0.1:4180**. Use the scenario dropdown to try a matching transfer, mismatched recipient, unsupported approval, cap exceeded with or without guardian consent, and a listed destination. Read the verdict, attestation and execution receipts, and before/after balance. Ctrl+C stops the process. Blockchain state is intentionally ephemeral and resets on restart. First launch compiles and deploys seven contracts, which can take a few seconds. Some Node versions show a Ganache native-module warning; its bundled JS fallback is sufficient. The app listens only on IPv4 loopback; do not expose or use it with real assets.

Other commands:

- `npm run demo` runs all six cases and prints mined receipt hashes and gas measurements. For machine-readable output: `node src/demo.mjs > demo-output.json`.
- `npm run evaluate` fits the seeded model and evaluates it on a separate synthetic split, comparing unprotected, rules-only, ML-only, and hybrid variants. For a JSON file: `node src/evaluate.mjs > evaluation.json`.
- The locked dependencies are Ganache, ethers, and solc-js. The UI uses HTML/CSS/JavaScript and Node HTTP. No paid services are required.

## Architecture

| Component | Role |
| --- | --- |
| `src/chain.mjs` | Deploys the local chain, validates structured intent, decodes token calldata, reads on-chain preflight, gathers EIP-712 signatures, records and conditionally executes |
| `src/risk.mjs` | Seeded synthetic training, explainable logistic scoring, and deterministic rule overrides |
| `IntentRegistry` | Anchors salted intent hashes per actor with an expiry |
| `PolicyManager`, `GovernanceTimelock`, `ThreatRegistry` | Versioned policy/model configuration, committee votes and delay, and governance-maintained threat evidence hashes |
| `AttestationVerifier` | Checks unique eligible threshold signatures, domain, expiry, policy and model binding; records the verdict |
| `GuardedTransfer`, `DemoToken` | Enforce sender, recipient, amount, sequence, current policy, and independent STEP-UP confirmation for the lab asset |
| `test/`, `evidence/`, `screenshots/` | Automated checks, raw local-run evidence, and screenshots |

## Screenshots from the running app

[ALLOW: mined transfer](screenshots/allow.png) · [STEP-UP: guardian approval and mined transfer](screenshots/step-up.png) · [BLOCK: no transfer](screenshots/block.png)

## Scope and evaluation

The live path is an educational end-to-end prototype for a single test-token transfer. It is not a production wallet, an independently operated permissioned PBFT network, a mainnet fork, or an audited deployment. The seven signers are distinct keys in one isolated process and run the same score logic, not independent operators. The guardian and governance roles are simulated with separate local accounts. The threat list is governed directly; it does not implement contributor staking. The app uses a structured form rather than natural-language parsing. No real dataset or old experiment code was available. The new reproducible synthetic benchmark must not be represented as reproduction of the historical report results; in the current split the hybrid decision and rules-only baseline flag the same 161 of 164 labelled cases. There is no evidence here of real-world detection performance, general wallet protection, or improved recall over rules alone.

The archived Python simulator in `legacy/` is kept only for comparison and was itself a standalone reconstruction. Use the repository root for the live project. [Submission notes](REPORT_ADDENDUM.md).
