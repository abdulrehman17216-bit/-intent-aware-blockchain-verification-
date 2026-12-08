# Intent-Aware Blockchain Transaction Verification

Offline classroom simulation based on the design described in the technical report. The original experiment script was not available in the report file or in the saved files checked, so the implementation in this repo is a standalone reconstruction, not a reproduction of the report's historical results.

## Objective

Check whether a synthetic transaction's decoded effects match the user's declared intent before it would execute. Produce ALLOW, STEP-UP (additional confirmation), or BLOCK, with a reason. The demo uses sample identifiers only.

## Features

- Validates expected and actual recipient, asset, positive amount, and score inputs.
- Blocks recipient or asset mismatches; forces at least STEP-UP if the amount exceeds the declared cap, even at a low simulated score.
- Combines three supplied synthetic score inputs using 0.4 / 0.2 / 0.4 weights.
- Produces a deterministic SHA-256 fingerprint for comparison. This is not a signature, attestation, or blockchain record.
- Runs seven sample cases with explanations and supports JSON result export.

## Technology and installation

Python 3.10 or later. Only Python standard-library modules are required. Clone or download the repo, open a terminal in its root, and run:

```sh
python risk_engine_simulation.py --json-output demo_results.json
python -m unittest -v
```

On Windows, use `py` in place of `python` if needed.

## Evidence and scope

See `screenshots/demo-results.png` for a visual rendering of recorded outputs from the included run, and `demo_run.txt` for the original terminal output. These are not images of a deployed wallet. The archive does not include a real-chain connection, smart contracts, consensus nodes, transaction signing, trained ML model, or the dataset/code behind the report's 71.4% recall. No real funds, private keys, or user account data are used. The tests in this repo demonstrate behavior on selected examples, not fraud detection effectiveness.

## Submission

Submit this repo's actual link and the corresponding source archive to the LMS after checking the required scope with the instructor. If private, grant the instructor access. Use the wording in `REPORT_ADDENDUM.md` to identify this code correctly in the final report after adding the verified repo URL.

Optional: to regenerate the PNG from the saved CLI output, install Pillow (`python -m pip install Pillow`) and run `python render_demo.py`. Pillow is not needed to run the simulator or its tests.
