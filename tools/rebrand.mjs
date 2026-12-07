#!/usr/bin/env node
// QuantGit rebrand: replaces user-visible "Gitea" branding with "QuantGit".
//
//   node tools/rebrand.mjs           apply all edits (idempotent)
//   node tools/rebrand.mjs --check   change nothing; exit 1 if any edit is pending
//                                    or any user-visible "Gitea" remains outside KEPT
//   node tools/rebrand.mjs --list-kept   print the kept strings and why
//
// Go module paths, /api/v1, X-Gitea-* headers, GITEA_* env vars, code comments and
// identifiers are not touched. Rerun after regenerating swagger JSON or locales.
// No dependencies; Node >= 18.

import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');
const BRAND = 'QuantGit';
// Whole word "Gitea", case-sensitive. Excludes X-Gitea-*, GITEA_*, gitea.com, GiteaFoo, foo-Gitea.
const WORD = /(?<![A-Za-z0-9_-])Gitea(?![A-Za-z0-9_])/g;
const hasWord = (s) => new RegExp(WORD.source).test(s);

// Kept on purpose. The scanner allows exactly these; everything else must be rebranded.
const KEPT_LOCALE_KEYS = new Set([
  'repo.migrate.gitea.description', // migration source: describes importing from Gitea servers
  'repo.settings.web_hook_name_gitea', // webhook type name: the Gitea webhook payload format
  'admin.dashboard.new_version_hint', // upstream update notice: names the upstream Gitea release
]);
const CREDIT_HOME = 'QuantGit is based on Gitea';
const CREDIT_ADMIN = 'Based on Gitea';
const KEPT_TEMPLATE_LINES = [
  {file: 'templates/admin/auth/new.tmpl', test: (l) => l.trim() === 'Gitea', why: 'OAuth2 provider type label (a Gitea server as login source)'},
  {file: 'templates/admin/config.tmpl', test: (l) => l.includes(CREDIT_ADMIN), why: 'MIT credit to upstream, visible to admins'},
  {file: 'templates/home.tmpl', test: (l) => l.includes(CREDIT_HOME), why: 'MIT credit to upstream on the landing page'},
];
const SWAGGER_KEPT = 'deprecated for removal in Gitea 1.23';
const KEPT_OTHER = [
  ['templates/swagger/*.generated.json, routers/api/v1/api.go', SWAGGER_KEPT, 'historical upstream version number in API deprecation notes'],
  ['routers/web/repo/githttp.go', 'Basic realm="Gitea" and "Gitea (Basic Auth)"', 'Git Credential Manager matches realm "Gitea" to pick its built-in OAuth2 app'],
  ['routers/web/auth/oauth2_provider.go', 'Bearer/Basic realm="Gitea OAuth2"', 'RFC 6750 challenge on OAuth2 token/userinfo endpoints, read by OAuth client libraries, not shown in browsers'],
  ['routers/api/packages/container/container.go', 'Basic realm="Gitea Container Registry"', 'OCI registry challenge parsed by docker/podman clients; asserted by tests/integration/api_packages_container_test.go'],
  ['routers/web/auth/oauth.go', 'User-Agent "Gitea <ver>"', 'outgoing HTTP User-Agent, not user-visible'],
  ['public/.well-known/security.txt', 'Contact/Policy go-gitea SECURITY.md URLs', 'upstream vulnerability contact until QuantGit has its own'],
  ['modules/templates/util_render.go:256', 'gitea-eclipse', 'CSS/SVG identifier for the "auto" theme icon'],
  ['public/assets/img/gitea.svg', 'gitea.svg', 'icon for the Gitea migration source and webhook type'],
  ['*', 'X-Gitea-* headers, GITEA_* env vars, gitea.dev/... module path, /api/v1', 'API and integration compatibility'],
  ['*', 'log messages, code comments, template {{/* */}} comments, tests/*.ini.tmpl, contrib/, docker/', 'not user-visible in the web UI'],
  ['LICENSE, NOTICE.md', 'Gitea copyright notice', 'MIT License requirement'],
];

const problems = [];
const changed = [];

function readText(rel) {
  const raw = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  return {text: raw.replace(/\r\n/g, '\n'), crlf: raw.includes('\r\n')};
}
const pending = new Map(); // rel -> {text, crlf}
function stage(rel, text, crlf) {
  pending.set(rel, {text, crlf});
}

// ---- literal / regex edits -------------------------------------------------
const lit = (file, from, to) => ({
  file, label: `${from} -> ${to}`,
  done: (c) => !c.includes(from) && c.includes(to),
  applicable: (c) => c.includes(from),
  apply: (c) => c.split(from).join(to),
});
const remove = (file, label, re) => ({
  file, label: `remove ${label}`,
  done: (c) => !re.test(c),
  applicable: (c) => re.test(c),
  apply: (c) => c.replace(re, ''),
});
const insertAfter = (file, label, re, mark, build) => ({
  file, label: `insert ${label}`,
  done: (c) => c.includes(mark),
  applicable: (c) => re.test(c),
  apply: (c) => c.replace(re, build),
});
const whole = (file, content) => ({
  file, label: 'replace whole file',
  done: (c) => c === content,
  applicable: () => true,
  apply: () => content,
});

const HOME_TMPL = `{{template "base/head" .}}
<div role="main" aria-label="{{if .IsSigned}}{{ctx.Locale.Tr "dashboard"}}{{else}}{{ctx.Locale.Tr "home_title"}}{{end}}" class="page-content home">
\t<div class="tw-mb-8 tw-px-8">
\t\t<div class="center">
\t\t\t<img class="logo" width="220" height="220" src="{{AssetUrlPrefix}}/img/logo.svg" alt="{{ctx.Locale.Tr "logo"}}">
\t\t\t<div class="hero">
\t\t\t\t<h1 class="ui icon header title tw-text-balance">
\t\t\t\t\t{{AppName}}
\t\t\t\t</h1>
\t\t\t\t<h2 class="tw-text-balance">Private Git hosting for Quantrinity</h2>
\t\t\t</div>
\t\t</div>
\t</div>
\t<div class="ui stackable middle very relaxed page grid">
\t\t<div class="eight wide center column">
\t\t\t<h1 class="hero ui icon header">
\t\t\t\t{{svg "octicon-repo"}} Repositories
\t\t\t</h1>
\t\t\t<p class="large tw-text-balance">
\t\t\t\tHost code, issues and pull requests on infrastructure we run ourselves.
\t\t\t</p>
\t\t</div>
\t\t<div class="eight wide center column">
\t\t\t<h1 class="hero ui icon header">
\t\t\t\t{{svg "octicon-shield-lock"}} Invite-only
\t\t\t</h1>
\t\t\t<p class="large tw-text-balance">
\t\t\t\tAccounts are created by an administrator. Sign in with a passkey or two-factor authentication.
\t\t\t</p>
\t\t</div>
\t</div>
\t<div class="center tw-mt-8">
\t\t<p>${CREDIT_HOME}, used under the MIT License. See <a href="{{AssetUrlPrefix}}/licenses.txt">{{ctx.Locale.Tr "licenses"}}</a>.</p>
\t</div>
</div>
{{template "base/footer" .}}
`;

// Main's decision: reword the comments, keep upstream Contact/Policy until QuantGit has its own.
const SECURITY_TXT = `# This site runs QuantGit.
# Report problems specific to this site to its administrator.
# Vulnerabilities in the upstream code can be reported through the Contact link below.
Contact: https://github.com/go-gitea/gitea/blob/main/SECURITY.md
Policy: https://github.com/go-gitea/gitea/blob/main/SECURITY.md
Preferred-Languages: en
`;

const EDITS = [
  // templates
  remove('templates/base/footer_content.tmpl', 'Powered by Gitea footer link',
    /[ \t]*\{\{if ShowFooterPoweredBy\}\}\n[ \t]*<a target="_blank" href="https:\/\/about\.gitea\.com">\{\{ctx\.Locale\.Tr "powered_by" "Gitea"\}\}<\/a>\n[ \t]*\{\{end\}\}\n/),
  remove('templates/base/head_navbar.tmpl', 'signed-out Help link to docs.gitea.com',
    /[ \t]*\{\{if not \.IsSigned\}\}\n[ \t]*<a class="item" target="_blank" href="https:\/\/docs\.gitea\.com">\{\{ctx\.Locale\.Tr "help"\}\}<\/a>\n[ \t]*\{\{end\}\}\n/),
  remove('templates/base/head_navbar.tmpl', 'user-menu Help link to docs.gitea.com',
    /[ \t]*<a class="item" target="_blank" href="https:\/\/docs\.gitea\.com">\n[ \t]*\{\{svg "octicon-question"\}\}\n[ \t]*\{\{ctx\.Locale\.Tr "help"\}\}\n[ \t]*<\/a>\n/),
  remove('templates/install.tmpl', 'docker_helper docs link',
    /[ \t]*<p>\{\{ctx\.Locale\.Tr "install\.docker_helper" "https:\/\/docs\.gitea\.com\/installation\/install-with-docker"\}\}<\/p>\n\n?/),
  whole('templates/home.tmpl', HOME_TMPL),
  insertAfter('templates/admin/config.tmpl', 'upstream MIT credit',
    /^([ \t]*)<dd>\{\{AppVer\}\}\{\{\.AppBuiltWith\}\}<\/dd>\n/m, CREDIT_ADMIN,
    (m, ind) => `${m}${ind}<dt>Upstream</dt>\n${ind}<dd>${CREDIT_ADMIN} {{AppVer}}, MIT License. Copyright (c) 2016 The Gitea Authors, Copyright (c) 2015 The Gogs Authors.</dd>\n`),
  lit('templates/swagger/openapi-viewer.tmpl', '<title>Gitea API</title>', '<title>QuantGit API</title>'),
  lit('templates/repo/empty.tmpl', "via Gitea's web UI", "via QuantGit's web UI"),
  lit('templates/repo/settings/webhook/discord.tmpl', 'placeholder="Gitea"', 'placeholder="QuantGit"'),
  lit('templates/repo/settings/webhook/packagist.tmpl', 'placeholder="Gitea"', 'placeholder="QuantGit"'),
  lit('templates/repo/settings/webhook/slack.tmpl', 'placeholder="Gitea"', 'placeholder="QuantGit"'),
  whole('public/.well-known/security.txt', SECURITY_TXT),
  // frontend
  lit('web_src/js/bootstrap.ts', '`Gitea JavaScript code', '`QuantGit JavaScript code'),
  // Go defaults and visible server strings
  lit('modules/setting/server.go', 'MustString("Gitea: Git with a cup of tea")', 'MustString("QuantGit")'),
  lit('modules/setting/ui.go', 'Author:      "Gitea - Git with a cup of tea",', 'Author:      "QuantGit",'),
  lit('modules/setting/ui.go', 'Description: "Gitea (Git with a cup of tea) is a painless self-hosted Git service written in Go",', 'Description: "QuantGit is a self-hosted Git service",'),
  lit('routers/common/errpage.go', 'please collect error logs and report to Gitea issue tracker', 'please collect the error logs and contact the site administrator'),
  lit('routers/web/user/home.go', "Gitea isn't a key server", "QuantGit isn't a key server"),
  lit('tests/integration/user_test.go', "Gitea isn't a key server", "QuantGit isn't a key server"),
  lit('routers/web/repo/setting/webhook.go', '"Username": "Gitea",', '"Username": "QuantGit",'),
  lit('routers/api/packages/api.go', 'Basic realm="Gitea Package API"', 'Basic realm="QuantGit Package API"'),
];

// Files that must not keep upstream marketing/doc links after the edits above.
const FORBIDDEN_LINKS = /docs\.gitea\.com|about\.gitea\.com|gitea\.dev|go-gitea/;
// templates/install.tmpl is excluded: it only renders before INSTALL_LOCK and keeps the
// app.example.ini reference link and demo URL placeholder (contextual, kept like other docs links).
// public/.well-known/security.txt is excluded: it keeps the upstream Contact/Policy URLs on purpose.
const LINK_CLEAN_FILES = ['templates/base/footer_content.tmpl', 'templates/base/head_navbar.tmpl', 'templates/home.tmpl'];

function current(rel) {
  if (pending.has(rel)) return pending.get(rel);
  return readText(rel);
}

for (const e of EDITS) {
  const abs = path.join(ROOT, e.file);
  if (!fs.existsSync(abs)) { problems.push(`MISSING FILE ${e.file}`); continue; }
  const {text, crlf} = current(e.file);
  if (e.done(text)) continue;
  if (!e.applicable(text)) { problems.push(`ANCHOR NOT FOUND ${e.file}: ${e.label}`); continue; }
  const next = e.apply(text);
  stage(e.file, next, crlf);
  changed.push(`${e.file}: ${e.label}`);
}

// ---- swagger generated JSON ------------------------------------------------
for (const rel of ['templates/swagger/v1-swagger.generated.json', 'templates/swagger/v1-openapi3.generated.json']) {
  const {text, crlf} = current(rel);
  let n = 0;
  // Kept: "deprecated for removal in Gitea 1.23" names a historical upstream version.
  const next = text.split('\n').map((l) => (l.includes(SWAGGER_KEPT) ? l : l.replace(WORD, () => { n++; return BRAND; }))).join('\n');
  if (next === text) continue;
  try { JSON.parse(next); } catch (err) { problems.push(`ABORT ${rel}: JSON invalid after edit: ${err.message}`); continue; }
  stage(rel, next, crlf);
  changed.push(`${rel}: ${n} replacements`);
}

// ---- locales ---------------------------------------------------------------
const LINE_RE = /^(\s*)("(?:[^"\\]|\\.)*")(\s*:\s*)("(?:[^"\\]|\\.)*")(,?)(\s*)$/;
const localeDir = 'options/locale';
const localeFiles = fs.readdirSync(path.join(ROOT, localeDir)).filter((f) => /^locale_.+\.json$/.test(f)).sort();
const localeLeft = [];
for (const f of localeFiles) {
  const rel = `${localeDir}/${f}`;
  const {text, crlf} = current(rel);
  let before;
  try { before = JSON.parse(text); } catch (err) { problems.push(`ABORT ${rel}: not valid JSON: ${err.message}`); continue; }
  if (Object.values(before).some((v) => typeof v !== 'string')) { problems.push(`ABORT ${rel}: not a flat string map`); continue; }
  const lines = text.split('\n');
  let n = 0;
  let bad = false;
  const out = lines.map((line, i) => {
    const m = LINE_RE.exec(line);
    if (!m) {
      if (!/^\s*[{}]?\s*$/.test(line)) { problems.push(`ABORT ${rel}:${i + 1}: not a single-line "key": "value" entry`); bad = true; }
      return line;
    }
    const key = JSON.parse(m[2]);
    if (KEPT_LOCALE_KEYS.has(key)) return line;
    const val = m[4].replace(WORD, () => { n++; return BRAND; });
    return m[1] + m[2] + m[3] + val + m[5] + m[6];
  });
  if (bad) continue;
  const next = out.join('\n');
  const after = JSON.parse(next);
  const kb = Object.keys(before);
  const ka = Object.keys(after);
  if (kb.length !== ka.length || kb.some((k, i) => k !== ka[i])) { problems.push(`ABORT ${rel}: key set changed`); continue; }
  for (const k of KEPT_LOCALE_KEYS) if (before[k] !== after[k]) { problems.push(`ABORT ${rel}: kept key ${k} changed`); bad = true; }
  if (bad) continue;
  for (const [k, v] of Object.entries(after)) if (!KEPT_LOCALE_KEYS.has(k) && hasWord(v)) localeLeft.push(`${rel}: ${k}`);
  if (n) { stage(rel, next, crlf); changed.push(`${rel}: ${n} replacements`); }
}

// ---- leftover scan (on the staged result) ----------------------------------
const leftovers = [...localeLeft];
function walk(dir, pred, acc = []) {
  for (const ent of fs.readdirSync(path.join(ROOT, dir), {withFileTypes: true})) {
    const rel = `${dir}/${ent.name}`;
    if (ent.isDirectory()) walk(rel, pred, acc);
    else if (pred(rel)) acc.push(rel);
  }
  return acc;
}
const stripTmplComments = (s) => s.replace(/\{\{-?\s*\/\*[\s\S]*?\*\/\s*-?\}\}/g, (c) => c.replace(/[^\n]/g, ''));
for (const rel of walk('templates', (r) => r.endsWith('.tmpl') && !r.startsWith('templates/devtest/'))) {
  const lines = stripTmplComments(current(rel).text).split('\n');
  lines.forEach((l, i) => {
    if (!hasWord(l)) return;
    if (KEPT_TEMPLATE_LINES.some((k) => k.file === rel && k.test(l))) return;
    leftovers.push(`${rel}:${i + 1}: ${l.trim().slice(0, 120)}`);
  });
}
for (const rel of ['templates/swagger/v1-swagger.generated.json', 'templates/swagger/v1-openapi3.generated.json', 'public/.well-known/security.txt']) {
  current(rel).text.split('\n').forEach((l, i) => { if (hasWord(l) && !l.includes(SWAGGER_KEPT)) leftovers.push(`${rel}:${i + 1}: ${l.trim().slice(0, 120)}`); });
}
for (const rel of walk('web_src/js', (r) => /\.(ts|js|vue)$/.test(r) && !/\.test\.(ts|js)$/.test(r))) {
  current(rel).text.split('\n').forEach((l, i) => {
    const t = l.trim();
    if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
    if (hasWord(l.replace(/\/\/.*$/, ''))) leftovers.push(`${rel}:${i + 1}: ${t.slice(0, 120)}`);
  });
}
for (const rel of LINK_CLEAN_FILES) {
  const t = stripTmplComments(current(rel).text);
  if (FORBIDDEN_LINKS.test(t)) leftovers.push(`${rel}: still links to upstream (${t.match(FORBIDDEN_LINKS)[0]})`);
}

// ---- output ----------------------------------------------------------------
if (process.argv.includes('--list-kept')) {
  console.log('Kept locale keys:', [...KEPT_LOCALE_KEYS].join(', '));
  for (const k of KEPT_TEMPLATE_LINES) console.log(`Kept ${k.file}: ${k.why}`);
  for (const [f, s, why] of KEPT_OTHER) console.log(`Kept ${f}: ${s} (${why})`);
}

if (problems.length) {
  console.error(`rebrand: ${problems.length} problem(s), nothing written:`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(2);
}

if (CHECK) {
  for (const c of changed) console.error(`  pending: ${c}`);
  for (const l of leftovers.slice(0, 60)) console.error(`  leftover: ${l}`);
  if (leftovers.length > 60) console.error(`  ... ${leftovers.length - 60} more leftovers`);
  const ok = changed.length === 0 && leftovers.length === 0;
  console.log(`rebrand --check: ${changed.length} pending edit(s), ${leftovers.length} leftover visible "Gitea" string(s): ${ok ? 'OK' : 'FAIL'}`);
  process.exit(ok ? 0 : 1);
}

for (const [rel, {text, crlf}] of pending) fs.writeFileSync(path.join(ROOT, rel), crlf ? text.replace(/\n/g, '\r\n') : text);
for (const c of changed) console.log(`  changed: ${c}`);
console.log(`rebrand: ${changed.length} change(s) written, ${leftovers.length} leftover visible "Gitea" string(s)`);
for (const l of leftovers.slice(0, 60)) console.log(`  leftover: ${l}`);
if (leftovers.length > 60) console.log(`  ... ${leftovers.length - 60} more leftovers`);
