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
and deployment tooling (`.github/workflows/release.yml`, `ops/`).
Go module paths, the `/api/v1` API, `X-Gitea-*` headers, `GITEA_*` environment
variables, the "Gitea" migration source and webhook type, and code identifiers
are unchanged, so existing clients and integrations keep working.

The admin configuration page (Site Administration, Configuration) shows the
"QuantGit Version" row and an "Upstream" row crediting Gitea and the Gogs
authors under the MIT License. The home page carries a one-line MIT credit.

## Strings that still say "Gitea" on purpose

`node tools/rebrand.mjs --check` fails if any other user-visible "Gitea"
appears. `node tools/rebrand.mjs --list-kept` prints this list.

| Where | String | Why it is kept |
| --- | --- | --- |
| `routers/web/repo/githttp.go` | `Basic realm="Gitea"` | Git Credential Manager matches this realm to choose its built-in OAuth app |
| `routers/api/packages/container/container.go` | `Basic realm="Gitea Container Registry"` | parsed by docker/podman clients; asserted by `tests/integration/api_packages_container_test.go` |
| `routers/web/auth/oauth2_provider.go` | `Bearer realm="Gitea OAuth2"`, `Basic realm="Gitea OAuth2"` | machine-to-machine token endpoint challenges; never shown in the browser |
| `routers/web/auth/oauth.go` | User-Agent `Gitea <version>` | outgoing protocol header, not visible |
| locale `repo.migrate.gitea.description` | "Gitea" | migration source: importing from a Gitea server |
| locale `repo.settings.web_hook_name_gitea` | "Gitea" | webhook type: the Gitea payload format |
| locale `admin.dashboard.new_version_hint` | "Gitea %s is now available" | names the upstream release |
| `templates/admin/auth/new.tmpl` | "Gitea" | OAuth2 login-source provider type |
| `templates/admin/dashboard.tmpl` | blog.gitea.com link | upstream release blog for the new-version hint |
| swagger JSON, `routers/api/v1/api.go` | "deprecated for removal in Gitea 1.23" | historical upstream version number |
| `templates/home.tmpl`, `templates/admin/config.tmpl` | MIT credit lines | license credit |
| `modules/templates/util_render.go`, `public/assets/img/gitea.svg` | `gitea-eclipse`, `gitea.svg` | identifiers and the Gitea migration/webhook icon |
| server logs, CLI output, code and template comments, `tests/`, `contrib/`, `docker/`, `*.devtest.*` | various | not user-visible in the web UI |

## Upstream test fixtures that contain key material

The import commit contains dummy private keys used by upstream unit and
integration tests. They are not credentials of this project. Their paths are
listed in [`ops/SECRET_SCAN_ALLOWLIST.txt`](ops/SECRET_SCAN_ALLOWLIST.txt), and
the secret-scan gate checks that QuantGit commits never modify them.
