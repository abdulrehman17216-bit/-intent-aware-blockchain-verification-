# Submission and evaluation notes

**Source repository:** https://github.com/abdulrehman17216-bit/-intent-aware-blockchain-verification-

The current implementation runs the full guarded-transfer workflow on a local EVM development chain. Solidity contracts deploy and execute there; mined receipts and balance changes are included in the demo evidence. It is not a public/mainnet or production deployment. The seven verifier identities share one sandbox process and do not constitute a PBFT network.

The archived historical figures in the technical report were not reproduced. Use `evidence/live-run.json` for the local deployment/run, `evidence/test-run.txt` for automated functional tests, and `evidence/synthetic-evaluation.json` for the separate seeded benchmark. Its hybrid and rule-only variants have equal flag rates on this split. The runnable prototype demonstrates exact test-token transfer enforcement, not arbitrary smart-contract execution or general transaction/fraud coverage.

Download the matching full source-code ZIP and submit it and the repository URL through the LMS. Submit the revised report separately wherever the course requires it; it contains student details and is not included in the public repository.
