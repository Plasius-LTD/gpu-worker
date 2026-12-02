# Tokenless publication runtime

Status: Accepted, 2 December 2026. Task: #60; parent site Story #2571,
Feature #1597 and Epic #1596. The inherited flag is
`platform.public-artifact-integrity.enabled`; release safety is unconditional.

The owner requires every package to remain publishable without stored npm
credentials. Adopt the verified Schema publication client's explicit npm 11.6.2
pin, installed without lifecycle scripts, and recheck the exact qualified main
commit immediately before mutation. Require hosted GitHub OIDC and separate
empty temporary user/global npm configuration files, removed on success or
failure. This supersedes any older template decision that omitted the explicit
client installation or immediate final main check.

Retain the repository's build, package inventory, APIs, dependencies, CI runners,
quality thresholds, sealed tarball, source CI binding and protected production
release route. No new runtime flag evaluator is introduced. Tests execute the
actual workflow shell for success, moved main, failed fetch, missing identity,
isolated configuration and publication failure. See the linked
[design](../design/tokenless-release-guards.md) for validation and rollback.

Rollback stops publication while the reviewed pipeline is repaired. It must
never restore a publishing credential or introduce a local publisher.
