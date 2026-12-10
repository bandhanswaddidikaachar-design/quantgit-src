# QuantGit

QuantGit is Quantrinity's private Git service, live at **https://git.quantrinity.in**.
It hosts repositories, code review, issues, packages and Actions for the Quant
ecosystem. QuantGit is a maintained fork of [Gitea](https://github.com/go-gitea/gitea)
28.4.0, used under the MIT License; it is not stock Gitea.

## What runs in production

The service is a single QuantGit binary on a 1 GB OCI VM behind Caddy and
Cloudflare. The live instance uses:

- HTTPS only. SSH Git access is disabled; Git and API clients authenticate with
  scoped access tokens over HTTPS.
- SQLite for application data, with daily `gitea dump` backups.
- QuantGit light, dark and auto themes, served from the deployment overlay.

Anonymous visitors see only the sign-in page. Organization and repository access
is invite-based.

## Sign-in and identity

- **Sign in with QuantMail** is the primary path. QuantGit is an OIDC client of
  Quant ID, the identity provider embedded in QuantMail. A QuantMail user's first
  sign-in creates the QuantGit account; local self-signup is closed.
- Existing accounts can still sign in with a password and can enroll a passkey or
  TOTP second factor.
- Users with a passkey or 2FA use a scoped access token, created under
  **Settings > Applications**, for Git and API access.
- Password-reset mail is sent through QuantMail as
  `QuantGit <no-reply@quantmail.in>`.

## Quant Code and vm-runner

Quant Code is the Quant ecosystem's coding agent. QuantGit is its code host and
work queue: Quant Code works from issues and pull requests and uses the QuantGit
API and webhooks to report status.

Release builds, integration tests and other heavy jobs run on the fleet's
`vm-runner` build VM. The production QuantGit service does not run on `vm-runner`;
it runs on the OCI VM described above.

## Repository layout

| Path | Purpose |
| --- | --- |
| `cmd/`, `modules/`, `routers/`, `services/` | Go backend |
| `templates/`, `options/locale/`, `web_src/`, `public/` | Server-rendered UI, translations and assets |
| `tools/rebrand.mjs` | QuantGit branding gate for user-visible strings |
| `ops/deploy-binary.sh` | Verified release-binary install with automatic rollback |
| `.github/workflows/release.yml` | Draft `linux-amd64` release builds |
| `docs/` | Development, build and testing documentation |
| `NOTICE.md`, `NOTICES.txt`, `LICENSE` | Upstream attribution, notices and MIT license |

The live templates, theme CSS, logos, `app.ini` fragment, systemd timers, smoke
tests and deploy scripts are kept in the separate
`quant-dev/quantgit-custom` deployment overlay. This repository is the fork
source that produces the QuantGit binary.

## Building from source

Prerequisites are covered in [docs/build-setup.md](docs/build-setup.md); the full
build and release workflow is in [docs/build-source.md](docs/build-source.md) and
[docs/development.md](docs/development.md).

```bash
make deps-frontend
make generate-images
TAGS="bindata" make build
```

The build still produces a binary named `gitea` for command-line and integration
compatibility. Run `./gitea web` to start a server, or `./gitea help` for the
available commands.

Release tags use the form `quantgit-v28.4.0-N`. The release workflow builds
`quantgit-<version>-linux-amd64` and publishes a draft release with its SHA-256.
Copy the asset to the VM and install it there (the VM has no `gh`):

```bash
sudo ops/deploy-binary.sh --file ./quantgit-28.4.0-linux-amd64 --sha256 <reviewed-hash>
```

## Branding and attribution

QuantGit changes product name, logo, favicon and English UI text. Integration
surfaces that clients depend on keep their upstream names and values, including
Go module paths, `/api/v1`, `X-Gitea-*` headers, `GITEA_*` environment variables,
the Gitea migration source and the Gitea webhook type.

Run the branding gate before a release:

```bash
node tools/rebrand.mjs --check
```

The intentional exceptions, and the reason each is kept, are listed in
[NOTICE.md](NOTICE.md). Some upstream developer documentation and the translated
`README.zh-cn.md` / `README.zh-tw.md` files are still being brought in line; they
do not describe the live QuantGit service.

## License

QuantGit is distributed under the MIT License. The original Gitea and Gogs
copyright notices and the full license text are preserved in
[LICENSE](LICENSE) and [NOTICES.txt](NOTICES.txt).

Copyright (c) 2016 The Gitea Authors
Copyright (c) 2015 The Gogs Authors
