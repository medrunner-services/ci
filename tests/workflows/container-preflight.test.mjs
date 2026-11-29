import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { parse } from 'yaml';

function preflight(t, file, overrides = {}) {
  const root = mkdtempSync(join(tmpdir(), 'container-preflight-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const docker = join(root, 'docker');
  writeFileSync(docker, `#!/usr/bin/env bash
set -euo pipefail
printf '%s\\n' "$*" >> "$DOCKER_CALLS"
case "$*" in
  version)
    if [[ "$FAIL_DOCKER" == true ]]; then
      echo 'Docker endpoint unavailable' >&2
      exit 71
    fi
    ;;
  'buildx inspect --bootstrap')
    if [[ "$FAIL_BUILDER" == true ]]; then
      echo 'Selected builder unavailable' >&2
      exit 72
    fi
    ;;
  *) echo 'Unexpected Docker command' >&2; exit 99 ;;
esac
`, { mode: 0o755 });
  chmodSync(docker, 0o755);
  const workflow = parse(readFileSync(new URL('../../.github/workflows/' + file, import.meta.url), 'utf8'));
  const step = Object.values(workflow.jobs)[0].steps.find(step => step.name === 'Preflight self-hosted runner');
  const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : 'bash';
  const result = spawnSync(bash, ['--noprofile', '--norc', '-e', '-o', 'pipefail', '-c', step.run], {
    cwd: root,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: root + delimiter + process.env.PATH,
      DOCKER_HOST: 'tcp://kubedock.example.invalid:2475',
      DOCKER_CONTEXT: '',
      DOCKER_CALLS: join(root, 'docker-calls').replaceAll('\\', '/'),
      FAIL_DOCKER: 'false',
      FAIL_BUILDER: 'false',
      ...overrides,
    },
  });
  return { ...result, calls: readFileSync(join(root, 'docker-calls'), 'utf8').trim().split('\n') };
}

for (const file of ['wf-verify-container.yml', 'wf-publish-container.yml']) {
  test(file + ' accepts a working TCP Docker endpoint without checking a local socket', t => {
    const result = preflight(t, file);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(result.calls, ['version', 'buildx inspect --bootstrap']);
  });

  test(file + ' respects a configured Docker context', t => {
    const result = preflight(t, file, { DOCKER_HOST: '', DOCKER_CONTEXT: 'runner-context' });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(result.calls, ['version', 'buildx inspect --bootstrap']);
  });

  test(file + ' stops when the configured Docker endpoint is unavailable', t => {
    const result = preflight(t, file, { FAIL_DOCKER: 'true' });
    assert.equal(result.status, 71, result.stderr);
    assert.match(result.stderr, /Docker endpoint unavailable/);
    assert.deepEqual(result.calls, ['version']);
  });

  test(file + ' stops when the selected builder cannot bootstrap', t => {
    const result = preflight(t, file, { FAIL_BUILDER: 'true' });
    assert.equal(result.status, 72, result.stderr);
    assert.match(result.stderr, /Selected builder unavailable/);
    assert.deepEqual(result.calls, ['version', 'buildx inspect --bootstrap']);
  });
}
