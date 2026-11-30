import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {delimiter, join} from 'node:path';
import {test} from 'node:test';
import {parse} from 'yaml';

const workflow = parse(readFileSync(new URL('../../.github/workflows/wf-test-dotnet.yml', import.meta.url), 'utf8'));
const steps = workflow.jobs.test.steps;
const setup = steps.find(step => step.name === 'Setup PowerShell');

test('Redis tooling is opt-in, pinned, and leaves server lifetime to the fixture', () => {
  assert.equal(workflow.on.workflow_call.inputs['redis-version'].default, '');
  const redis = steps.find(step => step.name === 'Setup Redis');
  const archive = steps.find(step => step.name === 'Setup Redis archive support');
  assert.equal(redis.if, "${{ inputs.redis-version != '' }}");
  assert.equal(archive.if, redis.if);
  assert.equal(redis.uses, 'shogo82148/actions-setup-redis@150906fab87a5a47389690ecfe185c93119ae5dc');
  assert.equal(redis.with['redis-version'], '${{ inputs.redis-version }}');
  assert.equal(redis.with['auto-start'], 'false');
  assert.ok(steps.indexOf(archive) < steps.indexOf(redis));
  assert.ok(steps.indexOf(redis) < steps.findIndex(step => step.name === 'Test'));
});

test('PowerShell installation is opt-in and follows SDK setup', () => {
  assert.equal(workflow.on.workflow_call.inputs['powershell-version'].default, '');
  assert.equal(workflow.on.workflow_call.inputs['powershell-version'].type, 'string');
  assert.equal(setup.if, "${{ inputs.powershell-version != '' }}");
  assert.ok(steps.indexOf(setup) > steps.findIndex(step => step.name === 'Setup .NET'));
  assert.ok(steps.indexOf(setup) < steps.findIndex(step => step.name === 'Test'));
});

for (const failInstall of [false, true]) {
  test('PowerShell bootstrap ' + (failInstall ? 'propagates installation failure' : 'installs the exact version and verifies pwsh'), t => {
    const root = mkdtempSync(join(tmpdir(), 'dotnet-powershell-'));
    t.after(() => rmSync(root, {recursive: true, force: true}));
    const dotnet = join(root, 'dotnet');
    writeFileSync(dotnet, `#!/usr/bin/env bash
set -euo pipefail
printf '%s\\n' "$@" > "$INSTALL_ARGS"
[[ "$FAIL_INSTALL" != true ]] || exit 73
[[ "$1 $2 $3 $4 $5 $6" == 'tool install PowerShell --version 7.6.6 --tool-path' ]]
mkdir -p "$7"
printf '#!/usr/bin/env bash\\nprintf "7.6.6\\\\n"\\n' > "$7/pwsh"
chmod +x "$7/pwsh"
`, {mode: 0o755});
    chmodSync(dotnet, 0o755);
    const exported = join(root, 'github-path');
    writeFileSync(exported, '');
    const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : 'bash';
    const unix = value => value.replaceAll('\\', '/');
    const result = spawnSync(bash, ['--noprofile', '--norc', '-c', setup.run], {
      encoding: 'utf8', env: {...process.env, PATH: root + delimiter + process.env.PATH,
        RUNNER_TEMP: unix(root), GITHUB_PATH: unix(exported), POWERSHELL_VERSION: '7.6.6',
        INSTALL_ARGS: unix(join(root, 'args')), FAIL_INSTALL: String(failInstall)},
    });
    assert.equal(result.status, failInstall ? 73 : 0, result.stderr);
    assert.deepEqual(readFileSync(join(root, 'args'), 'utf8').trim().split('\n'),
      ['tool', 'install', 'PowerShell', '--version', '7.6.6', '--tool-path', unix(root) + '/medrunner-powershell']);
    assert.equal(readFileSync(exported, 'utf8').trim(), failInstall ? '' : unix(root) + '/medrunner-powershell');
    if (!failInstall) assert.match(result.stdout, /7\.6\.6/);
  });
}
