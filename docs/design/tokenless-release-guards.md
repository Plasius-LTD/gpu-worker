# Tokenless publication guards

Task #60 belongs to site Story #2571, Feature #1597 and Epic #1596. It inherits
`platform.public-artifact-integrity.enabled`; authentication and integrity remain
mandatory and cannot be disabled by that rollout control.

Reuse Schema's approved main `cd.yml` / production publication boundary. Pin the
reviewed npm client with installation scripts disabled in both release jobs, and
recheck current main immediately before npm publication. Retain the earlier
exact-source CI, archive, provenance, release and package-build checks.

The hosted publisher must require GitHub OIDC and use separate empty temporary
user/global npm configuration files. Existing ambient configuration cannot provide
a stored credential. Cleanup runs on success and failure, and npm errors propagate.
No dependency code or package lifecycle executes in the privileged publication step.

Tests execute the actual workflow shell with controlled command doubles: matching
and moved main, failed fetch, missing OIDC, isolated configuration, npm failure and
cleanup. Validate the client pin and retain all existing package coverage, build,
types, lint and audit gates. Verify protected source/main CI, ordinary production
CD, registry provenance and consumers before completion. Hold any independently
owned source or security blocker; do not merge unrelated work to release this task.

Rollback holds publication and repairs the approved pipeline. It never restores
an npm publishing credential or creates a local/alternate publisher.

The full audit also requires compatible process-launcher lock repairs for GHSA-ghv9-86vm-4v8m. Only existing development cross-spawn entries change to patched releases within their existing major ranges (7.1.2; 6.0.7 where required). Manifest dependency ranges and unrelated resolved entries stay unchanged. Installed-parser regressions fail before the repair and verify literal arguments, quoted/trailing-dot batch paths and line-break rejection afterwards, alongside a real ordinary child-process control. Native Windows execution is not claimed.
