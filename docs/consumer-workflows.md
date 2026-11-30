# Consumer workflow templates

Copy one template into each service repository as `.github/workflows/ci.yml`.

Each release caller owns its semantic-release configuration in `release.config.*`, `.releaserc*`, or the `semanticRelease` field in `package.json`.

The reusable workflow does not override caller release configuration. Branches, maintenance ranges, channels, tag format, and plugins remain caller-owned.

Pass `extra-plugins` only when the caller configuration uses a package that is not already bundled by the semantic-release action.

For release-history backpropagation, set release-ref-name to the source branch; its channel name is caller-owned.

The called release and publish jobs set their protected environment through `environment-name`.

Do not add an `environment` key to a reusable-workflow caller job.

The callee owns the protected job so its environment gate covers the actual release or publication step.

The templates leave automatic PR approval disabled because it requires a separate `PR_AUTOMATION_PAT` identity.

Set `backpropagation-approve: true` and pass that optional secret only where the organization permits automated approvals.

## API

```yaml
name: CI

on:
  pull_request:
    branches: [main, release/rc, release/stable]
  push:
    branches: [main, release/rc, release/stable]

permissions: {}

jobs:
  test:
    uses: medrunner-services/ci/.github/workflows/wf-test-dotnet.yml@v1
    permissions:
      contents: read
    with:
      target: MedrunnerApi.sln
      dotnet-version: 10.0.x
      locked-mode: false

  verify-container:
    needs: test
    uses: medrunner-services/ci/.github/workflows/wf-verify-container.yml@v1
    permissions:
      contents: read
    with:
      context: .
      dockerfile: Dockerfile

  release:
    if: ${{ github.event_name == 'push' }}
    needs: verify-container
    uses: medrunner-services/ci/.github/workflows/wf-release-semantic.yml@v1
    permissions:
      contents: write
      issues: write
      pull-requests: write
    with:
      environment-name: release
      backpropagation-approve: false

  publish:
    if: ${{ github.event_name == 'push' && needs.release.outputs.release-published == 'true' }}
    needs: release
    uses: medrunner-services/ci/.github/workflows/wf-publish-container.yml@v1
    permissions:
      contents: read
      packages: write
    with:
      environment-name: publish-ghcr
      image: ghcr.io/medrunner-services/backend-api
      context: .
      dockerfile: Dockerfile
      version: ${{ needs.release.outputs.new-version }}
      release-tag: ${{ needs.release.outputs.new-tag }}
      channel: ${{ needs.release.outputs.new-channel }}
```

## bot-med

```yaml
name: CI

on:
  pull_request:
    branches: [main, release/rc, release/stable]
  push:
    branches: [main, release/rc, release/stable]

permissions: {}

jobs:
  test:
    uses: medrunner-services/ci/.github/workflows/wf-test-node.yml@v1
    permissions:
      contents: read
      packages: read
    with:
      node-version: 24.x
      private-packages: true
      run-build: true
      run-lint: true
      run-prettier: true
      run-test: true

  verify-container:
    needs: test
    uses: medrunner-services/ci/.github/workflows/wf-verify-container.yml@v1
    permissions:
      contents: read
      packages: read
    with:
      context: .
      dockerfile: Dockerfile

  release:
    if: ${{ github.event_name == 'push' }}
    needs: verify-container
    uses: medrunner-services/ci/.github/workflows/wf-release-semantic.yml@v1
    permissions:
      contents: write
      issues: write
      pull-requests: write
    with:
      environment-name: release
      backpropagation-approve: false

  publish:
    if: ${{ github.event_name == 'push' && needs.release.outputs.release-published == 'true' }}
    needs: release
    uses: medrunner-services/ci/.github/workflows/wf-publish-container.yml@v1
    permissions:
      contents: read
      packages: write
    with:
      environment-name: publish-ghcr
      image: ghcr.io/medrunner-services/bot-med
      context: .
      dockerfile: Dockerfile
      version: ${{ needs.release.outputs.new-version }}
      release-tag: ${{ needs.release.outputs.new-tag }}
      channel: ${{ needs.release.outputs.new-channel }}
```

## bot-mod

```yaml
name: CI

on:
  pull_request:
    branches: [main, release/rc, release/stable]
  push:
    branches: [main, release/rc, release/stable]

permissions: {}

jobs:
  test:
    uses: medrunner-services/ci/.github/workflows/wf-test-node.yml@v1
    permissions:
      contents: read
      packages: read
    with:
      node-version: 22.x
      private-packages: true
      run-build: true
      run-lint: true
      run-prettier: true
      run-test: true

  verify-container:
    needs: test
    uses: medrunner-services/ci/.github/workflows/wf-verify-container.yml@v1
    permissions:
      contents: read
      packages: read
    with:
      context: .
      dockerfile: Dockerfile

  release:
    if: ${{ github.event_name == 'push' }}
    needs: verify-container
    uses: medrunner-services/ci/.github/workflows/wf-release-semantic.yml@v1
    permissions:
      contents: write
      issues: write
      pull-requests: write
    with:
      environment-name: release
      backpropagation-approve: false

  publish:
    if: ${{ github.event_name == 'push' && needs.release.outputs.release-published == 'true' }}
    needs: release
    uses: medrunner-services/ci/.github/workflows/wf-publish-container.yml@v1
    permissions:
      contents: read
      packages: write
    with:
      environment-name: publish-ghcr
      image: ghcr.io/medrunner-services/bot-mod
      context: .
      dockerfile: Dockerfile
      version: ${{ needs.release.outputs.new-version }}
      release-tag: ${{ needs.release.outputs.new-tag }}
      channel: ${{ needs.release.outputs.new-channel }}
```

## Pages delivery

For standalone static portals, use the [Pages caller example](../examples/pages-portal.yml) and [Pages delivery guide](pages-delivery.md). The caller reuses Node validation and semantic release, selects its branch/environment, and invokes one shared build/deploy workflow. PRs validate; merges deploy automatically without infrastructure provisioning or dynamic previews.

## Self-hosted container endpoints

For .NET tests that invoke `pwsh`, set `powershell-version: 7.6.6` on the `wf-test-dotnet.yml` caller.
The workflow installs and verifies the exact PowerShell tool version without administrator privileges before running tests.
Omit the input to use the runner's existing tools.
For a job-local Redis process fixture, also set `redis-version: 8.2.5`.
The pinned setup action verifies its archive checksum and exports the Redis binary directory on PATH, with automatic server startup disabled.
The workflow installs the archive extractor if the minimal runner lacks it; the fixture owns ports, credentials, process lifetime and cleanup.

Container verification and publication use the Docker client's configured endpoint, including an injected `DOCKER_HOST` or Docker context.
Their self-hosted preflight checks the Docker API and bootstraps the selected Buildx builder; remote endpoints do not require a local `/var/run/docker.sock`.
The Docker API check does not establish whether its sandbox permits the mount operations required by BuildKit.

Set `buildkit-endpoint` to use a dedicated BuildKit service with the Buildx `remote` driver instead.
This mode checks the remote builder without requiring a Docker daemon; an empty endpoint retains the Docker-backed behavior.
The caller owns endpoint selection and must have network access to its builder.
When KubeDock disallows BuildKit mounts, retain it for test containers and select a dedicated BuildKit endpoint for image builds.
Private dependencies retain their BuildKit secret mounts in either builder mode.

## Version-derived images

Every publish job passes the release outputs directly to the GHCR workflow.

The publisher checks out `new-tag` before it invokes Docker Buildx.

Consequently, the published image is built from the semantic-release tag instead of the moving release branch head.

Dockerfiles may declare `ARG VERSION` and consume it to stamp binary metadata without committing package or project version files.

Service repository modifications, including the optional Dockerfile `ARG VERSION` adaptation, are outside this CI-platform change.
