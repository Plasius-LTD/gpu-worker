const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const workflow = fs.readFileSync(path.join(root, '.github/workflows/cd.yml'), 'utf8');
const publisher = workflow.split('\n  publish:\n')[1];
const expected = 'a'.repeat(40);

function step(name, source = publisher) {
  const block = source?.split(`      - name: ${name}\n`)[1]?.split('\n      - name:')[0];
  assert.ok(block, `Missing release step: ${name}`);
  const script = block.split('        run: |\n')[1];
  assert.ok(script, `Missing shell for ${name}`);
  return script.split('\n').map(line => line.replace(/^ {10}/u, '')).join('\n');
}

function scratch(run) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'publication-boundary-'));
  try { return run(directory); } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}

test('release jobs pin the reviewed npm client before inspecting the runtime', () => {
  const blocks = workflow.split('      - name: Verify release runtime\n').slice(1);
  assert.equal(blocks.length, 2);
  for (const block of blocks) {
    const script = block.split('\n      - name:')[0];
    const install = script.indexOf('npm install --global npm@11.6.2 --ignore-scripts --registry https://registry.npmjs.org');
    assert.ok(install >= 0 && install < script.indexOf('ACTUAL_NPM='));
    assert.match(script, /set -euo pipefail/u);
  }
});

test('the final fence is immediately before the hosted production OIDC publisher', () => {
  assert.match(publisher, /runs-on: ubuntu-latest\n {4}environment: production/u);
  assert.match(publisher, /id-token: write/u);
  assert.doesNotMatch(publisher, /NPM_TOKEN|NPM_BOOTSTRAP_TOKEN|NODE_AUTH_TOKEN|registry-url:/u);
  const fence = publisher.indexOf('- name: Revalidate exact main immediately before npm publication');
  const publish = publisher.indexOf('- name: Publish package through npm OIDC');
  assert.ok(fence >= 0 && publish > fence);
  assert.equal((publisher.slice(fence, publish).match(/- name:/gu) ?? []).length, 1);
});

for (const [name, current, fetchExit, succeeds] of [
  ['matching main', expected, 0, true],
  ['moved main', 'b'.repeat(40), 0, false],
  ['failed fetch', expected, 7, false],
]) test(`actual final fence handles ${name}`, () => {
  const mock = `git() { if [ "$1" = fetch ]; then return "$FETCH_EXIT"; fi; if [ "$1" = rev-parse ] && [ "$2" = refs/remotes/origin/main ]; then printf '%s\\n' "$CURRENT_MAIN"; return 0; fi; return 99; };\n`;
  const result = spawnSync('bash', ['-c', mock + step('Revalidate exact main immediately before npm publication') + '\nprintf passed'], {
    encoding: 'utf8', env: { PATH: process.env.PATH, EXPECTED_SHA: expected, CURRENT_MAIN: current, FETCH_EXIT: String(fetchExit) },
  });
  assert.equal(result.status === 0, succeeds, result.stderr);
  assert.equal(result.stdout.includes('passed'), succeeds);
});

for (const [name, oidc, npmExit] of [['missing OIDC', false, 0], ['success', true, 0], ['npm failure', true, 42]]) {
  test(`actual publisher isolates configuration and cleans up on ${name}`, () => scratch(directory => {
    fs.writeFileSync(path.join(directory, 'ambient.npmrc'), 'ambient configuration must not be used\n');
    const trace = path.join(directory, 'trace');
    const mock = `npm() { test -f "$NPM_CONFIG_USERCONFIG" && test -f "$NPM_CONFIG_GLOBALCONFIG" || return 91; test "$NPM_CONFIG_USERCONFIG" != "$NPM_CONFIG_GLOBALCONFIG" || return 92; test ! -s "$NPM_CONFIG_USERCONFIG" && test ! -s "$NPM_CONFIG_GLOBALCONFIG" || return 93; printf '%s\\n' "$@" > "$TRACE"; return "$NPM_EXIT"; };\n`;
    const env = { PATH: process.env.PATH, RUNNER_TEMP: directory, TARBALL: 'verified-package.tgz', DIST_TAG: 'latest', TRACE: trace,
      NPM_EXIT: String(npmExit), NPM_CONFIG_USERCONFIG: path.join(directory, 'ambient.npmrc'), NPM_CONFIG_GLOBALCONFIG: path.join(directory, 'ambient.npmrc') };
    if (oidc) Object.assign(env, { ACTIONS_ID_TOKEN_REQUEST_URL: 'https://example.invalid/oidc', ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'test-only' });
    const result = spawnSync('bash', ['-c', mock + step('Publish package through npm OIDC')], { cwd: directory, env, encoding: 'utf8' });
    assert.equal(result.status, oidc ? npmExit : 1, result.stderr);
    assert.equal(fs.existsSync(trace), oidc);
    if (oidc) {
      const args = fs.readFileSync(trace, 'utf8').trim().split('\n');
      assert.deepEqual(args.slice(0, 3), ['publish', './verified-package.tgz', '--ignore-scripts']);
      assert.ok(args.includes('--provenance'));
    }
    assert.deepEqual(fs.readdirSync(directory).sort(), oidc ? ['ambient.npmrc', 'trace'] : ['ambient.npmrc']);
  }));
}
