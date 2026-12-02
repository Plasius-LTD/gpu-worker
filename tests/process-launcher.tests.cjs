const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const path = require('node:path');
const { runInNewContext } = require('node:vm');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const lock = JSON.parse(readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const copies = Object.entries(lock.packages).filter(([name]) => name.endsWith('node_modules/cross-spawn'));
assert.ok(copies.length > 0, 'exercise every installed process launcher');

for (const [location, entry] of copies) {
  const local = createRequire(path.join(root, location, 'package.json'));
  const launcher = local('./index.js');
  const escape = local('./lib/util/escape');
  // Simulate only parsing, never execute crafted commands or cmd.exe.
  function windowsParser(resolve = parsed => path.win32.join('C:\\tools', parsed.command)) {
    const module = { exports: {} };
    runInNewContext(readFileSync(local.resolve('./lib/parse'), 'utf8'), {
      module, process: { platform: 'win32', env: { comspec: 'cmd.exe' } },
      require(name) {
        if (name === 'path') return path.win32;
        if (name === './util/escape') return escape;
        if (name === './util/readShebang') return () => null;
        if (name === './util/resolveCommand') return resolve;
        throw Error('unexpected-parser-dependency');
      },
    });
    return module.exports;
  }

  test(`${location}: lock and installation use compatible patched copies`, () => {
    const [major, minor, patch] = entry.version.split('.').map(Number);
    assert.ok((major === 7 && minor >= 1) || (major === 6 && (minor > 0 || patch >= 7)));
    assert.equal(entry.dev, true);
    assert.equal(entry.resolved, `https://registry.npmjs.org/cross-spawn/-/cross-spawn-${entry.version}.tgz`);
    assert.match(entry.integrity, /^sha512-/u);
    assert.equal(local('./package.json').version, entry.version);
  });

  test(`${location}: batch arguments retain literal quotes and environment references`, () => {
    assert.equal(escape.batchArgument('" & echo marker & "'), '""" & echo marker & """');
    assert.equal(escape.batchArgument('%fixture%'), '"%%cd:~,%fixture%%cd:~,%"');
    assert.equal(escape.batchArgument('!fixture!'), '"!fixture!"');
    assert.equal(escape.batchArgument('project files'), '"project files"');
    assert.equal(escape.batchArgument(''), '""');
  });

  test(`${location}: quoted and trailing-dot batch paths disable delayed expansion`, () => {
    const parse = windowsParser();
    for (const command of ['runner.cmd', 'runner.bat', 'runner.cmd. ', '"runner.cmd"']) {
      const result = parse(command, ['" & echo marker & "', '%fixture%', '!fixture!']);
      assert.equal(result.command, 'cmd.exe');
      assert.deepEqual(Array.from(result.args.slice(0, 5)), ['/d', '/e:on', '/v:off', '/s', '/c']);
      assert.ok(result.args[5].includes('""" & echo marker & """'));
      assert.ok(result.args[5].includes('"%%cd:~,%fixture%%cd:~,%"'));
      assert.ok(result.args[5].includes('"C:\\tools\\runner.'));
      assert.equal(result.options.windowsVerbatimArguments, true);
    }
    const executable = parse('runner.exe', ['project files']);
    assert.equal(executable.command, 'runner.exe');
    assert.deepEqual(Array.from(executable.args), ['project files']);
    const unresolved = windowsParser(parsed => parsed.command === 'runner' ? 'C:\\tools\\runner.cmd' : null)('runner. ', ['" & echo marker & "']);
    assert.deepEqual(Array.from(unresolved.args.slice(0, 5)), ['/d', '/e:on', '/v:off', '/s', '/c']);
    assert.ok(unresolved.args[5].includes('""" & echo marker & """'));
  });

  test(`${location}: command and argument boundaries reject line breaks`, () => {
    for (const value of ['first\nsecond', 'first\rsecond', 'first\r\nsecond']) {
      for (const name of ['command', 'argument', 'batchCommand', 'batchArgument']) {
        assert.throws(() => escape[name](value), /cannot contain line breaks/u);
      }
      assert.throws(() => windowsParser()('runner.cmd', [value]), /cannot contain line breaks/u);
    }
  });

  test(`${location}: ordinary child-process arguments remain literal`, () => {
    const args = ['project files', 'quote"value', 'percent%value', 'ampersand&value', ''];
    const child = launcher.sync(process.execPath, ['-e', 'process.stdout.write(JSON.stringify(process.argv.slice(1)))', ...args],
      { encoding: 'utf8', shell: false, timeout: 5000 });
    assert.equal(child.error ?? undefined, undefined); assert.equal(child.status, 0); assert.equal(child.stderr, '');
    assert.deepEqual(JSON.parse(child.stdout), args);
  });
}
