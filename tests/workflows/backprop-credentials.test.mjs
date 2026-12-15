import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { parse } from 'yaml';

test('backpropagation checks credentials for the selected approval mode before creating a PR', () => {
  const workflow = parse(readFileSync(new URL('../../.github/workflows/wf-release-semantic.yml', import.meta.url), 'utf8'));
  const script = workflow.jobs.release.steps.find(step => step.name === 'Validate backpropagation credentials').run;
  const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : 'bash';
  const run = overrides => execFileSync(bash, ['-c', script], { encoding: 'utf8', stdio: 'pipe', env: {
    ...process.env, APPROVE: 'true', APPROVE_WITH_GITHUB_TOKEN: 'false', PR_CREATION_PAT: '', PR_AUTOMATION_PAT: '', ...overrides,
  }});
  assert.throws(() => run({}), /PR_AUTOMATION_PAT is required/);
  assert.throws(() => run({ APPROVE_WITH_GITHUB_TOKEN: 'true' }), /PR_CREATION_PAT is required/);
  assert.equal(run({ APPROVE_WITH_GITHUB_TOKEN: 'true', PR_CREATION_PAT: 'fixture-author-token' }), '');
  assert.equal(run({ PR_AUTOMATION_PAT: 'fixture-review-token' }), '');
  assert.equal(run({ APPROVE: 'false' }), '');
});

test('backpropagation remains attempted and non-blocking after a successful release', () => {
  const workflow = parse(readFileSync(new URL('../../.github/workflows/wf-release-semantic.yml', import.meta.url), 'utf8'));
  const steps = workflow.jobs.release.steps;
  const release = steps.find(step => step.id === 'semantic');
  assert.notEqual(release['continue-on-error'], true, 'actual publication errors must fail CI');
  const backpropagation = steps.slice(steps.indexOf(release) + 1, -1);
  assert.ok(backpropagation.length > 0);
  for (const step of backpropagation) {
    assert.equal(step['continue-on-error'], true, `${step.name} must not block publication`);
  }
  const attempt = steps.find(step => step.id === 'backpropagate');
  assert.equal(attempt.if, "${{ steps.backprop-preflight.outputs.needed == 'true' }}");
  const summary = steps.at(-1);
  const result = execFileSync('bash', ['-c', summary.run], { encoding: 'utf8', env: {
    ...process.env, BACKPROP_FAILED: 'true', BACKPROP_OUTCOME: 'failure',
    RELEASE_PUBLISHED: 'true', NEW_VERSION: '2.10.0', NEW_TAG: 'v2.10.0', NEW_CHANNEL: '',
    BACKPROP_NEEDED: 'true', BACKPROP_REASON: 'history must be back-propagated',
    BACKPROP_PR_URL: '', BACKPROP_PR_NUMBER: '', GITHUB_STEP_SUMMARY: '/dev/null',
  }});
  assert.match(result, /::warning::Release succeeded, but stable backpropagation failed/);
});
