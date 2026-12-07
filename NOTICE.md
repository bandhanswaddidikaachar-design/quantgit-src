# NOTICE

QuantGit is a modified distribution of [Gitea](https://github.com/go-gitea/gitea),
used under the MIT License. The original license text is kept unchanged in
[`LICENSE`](LICENSE).

- Upstream project: Gitea
- Upstream tag: `v28.4.0`
- Upstream commit: `0b5dfdeeeaadf6350314246c5936b53cce38170c`
- Import commit in this repository: tagged `upstream-v28.4.0`

Copyright (c) 2016 The Gitea Authors
Copyright (c) 2015 The Gogs Authors

Changes made by QuantGit are limited to user-visible branding (product name,
logo, favicon, and English UI text), applied by `tools/rebrand.mjs`, plus build
and deployment tooling (`.github/workflows/quantgit-release.yml`, `ops/`).
Go module paths, the `/api/v1` API, `X-Gitea-*` headers, `GITEA_*` environment
variables, the "Gitea" migration source and webhook type, and code identifiers
are unchanged, so existing clients and integrations keep working.

The QuantGit admin "QuantGit Version" page reports the upstream Gitea version
the binary is built from.

## Upstream test fixtures that contain key material

The import commit contains dummy private keys used by upstream unit and
integration tests. They are not credentials of this project. Their paths are
listed in [`ops/SECRET_SCAN_ALLOWLIST.txt`](ops/SECRET_SCAN_ALLOWLIST.txt), and
the secret-scan gate checks that QuantGit commits never modify them.
