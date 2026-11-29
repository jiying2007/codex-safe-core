# Paired Core performance measurements

Performance Trend resolves the newest final immutable Core release on the
candidate's ancestry with a **distinct runtime digest**. It verifies the release
attestation and `CORE_DIGESTS.json` asset, then checks out that exact commit
in a separate worktree and verifies the runtime digest against the checkout.
Governance-only commits do not make the latest identical runtime a valid
baseline. A missing verified distinct runtime stops qualification.

The current benchmark harness measures both runtime checkouts in the same job
with the same Node executable, workload and resource limits. Seven pairs run
in isolated subprocesses, alternating which side runs first. Each subprocess
has a 30-second deadline. Source SHAs and clean tracked files are checked before
and after measurement; both runtime digests must match the resolved identities.
The report includes harness and orchestrator hashes; workload SHA and byte
count must match the common harness, and per-phase samples must match the raw
ordered observations.

Raw observations, including a failed child and all observations preceding it,
are uploaded before comparison. Missing or invalid samples are never zero-cost
or zero-time observations. Relative latency/RSS limits remain 10 percent and
the absolute limits remain 5 seconds / 256 MiB. A failure prevents publication
of passing immutable evidence. Existing historical snapshots remain immutable;
their measurements from different runners are not reused as denominators.

The new asset has `kind: paired-core-performance` and contains `baseline`,
`candidate`, `comparison`, and ordered raw `sampling.observations`. It is a
deterministic 4 MiB microbenchmark. The seven-sample P95 fields are observed
maxima useful for diagnosis, not a population latency SLO. Estimated tokens
describe this synthetic workload, not actual model usage, cost savings, or
proof of unchanged model quality. Product and model qualification remain
separate.

The existing Performance Trend workflow runs on relevant main-branch changes
as well as its existing manual/weekly triggers. No new scheduled job or model
invocation is introduced. CI regression tests exercise source selection,
measurement failure, real subprocess loading, clean-source identity and the
unchanged absolute/relative budgets.

Parser and performance-harness changes now run two read-only, same-runner paired comparisons inside the existing PR CI Gate: the latest distinct immutable released runtime and its previous distinct predecessor. Each comparison verifies the exact candidate checkout and released digest asset, preserves seven pairs before the gate, and must meet the existing budgets. This prevents an already-regressed latest release from becoming the only denominator. Unrelated PRs retain their existing diagnostic samples; main Performance Trend remains the only publisher of immutable performance evidence.
