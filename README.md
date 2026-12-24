# Release Action

This GitHub action handles versioning and releasing to GitHub releases.

## What does it do

The action releases pull requests that are **merged** into the target branch and carry one of the following
labels, adhering to [semantic versioning version 2](https://semver.org):

| Name | Description |
| ---- | ----------- |
| major | Breaking changes have been implemented in public APIs and/or behavior |
| minor | New capabilities have been added |
| patch | Bug fixes |

For a merged pull request the new version is the latest release - or the highest existing version tag when
there are no releases yet - incremented according to the label.

A merged pull request can also carry `no-release` instead, when nothing about it is meant to be published -
documentation, CI, tooling or spec-only changes. This is a decision, not an omission: it reports the `reason`
output as `no-release` rather than `no-label`, so a workflow that fails on a forgotten label does not also fail
on a deliberate one.

A merged pull request carrying more than one of these - `major` with `patch`, or a bump with `no-release` - releases
nothing and reports the `reason` output as `error`, logging the labels it found. Remove all but one, then release:

* A workflow triggered by `push` finds the merged pull request and its labels from the commit when it runs, so
  re-running it picks up the corrected labels.
* A workflow triggered by `pull_request` reads the pull request from the event payload, and a re-run replays the
  payload of the original run, with the old labels. Re-running it fails the same way. Release with a
  `workflow_dispatch` run that passes an explicit `version` instead - see [Manual runs](#manual-runs) - and pass the
  merged pull request's description as the `release-notes` input. Without it the release has no notes of the
  pull request's and closes none of the issues it delivered.

If none of these labels are present, it does not consider this to be a release: no GitHub release is produced
and `should-publish` is `false`, with the `reason` output set to `no-label`.

The label names and the tag prefix are conventions you can change - see [Inputs](#inputs) (`major-labels`,
`minor-labels`, `patch-labels`, `no-release-labels`, `tag-prefix`).

### A pull request must be merged, not merely closed

Nothing is ever released for a pull request that was **closed without being merged** - regardless of which
release labels it carries. This is worth stating explicitly because it is easy to get wrong: a closed,
unmerged pull request has `state: closed` just like a merged one, and GitHub keeps the SHA of the last
*test* merge commit in its `merge_commit_sha`. That SHA is exactly what a `pull_request` event reports as
`github.sha`, so anything that keys off the state or off the commit alone will mistake an abandoned pull
request for a merged one. The action keys off the merge itself (`merged` / `merged_at`).

Pull requests raised by Dependabot never produce a release either.

### Prereleases for pull requests

The action also looks at the branch refs of the pull request, which makes it possible to build and test
artifacts belonging to a pull request before it is merged.

* If the **head** branch is named after a semantic version - `1.2.3` - the version becomes
  `1.2.3-pr<number>.<short sha>` and `isolated-for-pull-request` is `true`: the artifact belongs to that pull
  request alone.
* If the head branch is named after a semantic version that already carries a prerelease - `1.2.3-alpha` -
  the version becomes `1.2.3-alpha.<short sha>` and `isolated-for-pull-request` is `false`: the artifact lands
  on a channel shared with everything else built from that branch.
* If the head branch is not named after a version, the **base** branch is looked at the same way.
* Otherwise the version is derived from the latest release of the repository. In this case an open pull
  request only produces a prerelease while it is a **draft**; a non-draft open pull request sets
  `should-publish` to `false`.

A prerelease publishes artifacts but never creates a GitHub release - `should-publish` is `true` while no
release is cut.

### Release notes

When a release is created without notes of its own - a merged pull request with an empty body, or an explicit
`version` without `release-notes` - GitHub's own generated release notes are used, so the release always has a
meaningful body rather than an empty one.

HTML comments (`<!-- ... -->`) are removed from the notes before the release is created. Pull request templates
carry their guidance in a comment, and authors often leave it in place; the release page hides it, but the
published body would keep it for every API consumer. Comments shown inside fenced or inline code are left alone,
and a comment that is never closed is kept as written. A fence that is never closed does not protect what follows
it: the comments after a stray fence are still removed. Notes holding nothing but a comment count as no notes, so
GitHub generates them.

Every run also writes a short decision table to the job summary, so you can see at a glance what the action
decided and why.

### The two stages

The action runs a **main** stage and a **post** stage:

* The **main** stage decides everything: whether this run publishes at all, which version it publishes, and
  whether a GitHub release should be created. It sets the outputs and records the decision.
* The **post** stage runs only on `success()` and carries that decision out, creating the GitHub release.

The post stage never works the version out for itself - it only acts on what the main stage decided. That is
what guarantees the two stages cannot disagree, and that a run which decided against publishing cannot end up
creating a release anyway. If the main stage never recorded a decision, the post stage releases nothing.

Release creation is idempotent: an existing release for the same tag and commit, or for the same commit, is
left alone. A release for the same tag that points at a **different** commit fails the post stage - see
[Concurrent runs](#concurrent-runs).

To create the release later in a separate job, see [Deferred release (opt-in)](#deferred-release-opt-in).

## Usage

Below is an example of use with a .NET pipeline:

```yml
name: Publish

env:
  NUGET_OUTPUT: ./Artifacts/NuGet

on:
  pull_request:
    types: [closed]

# Creating the GitHub release needs a write-capable token. See "Permissions" below.
permissions:
  contents: write

jobs:
  build:
    runs-on: ubuntu-latest

    steps:
      - name: Checkout code
        uses: actions/checkout@v7

      - name: Setup .NET
        uses: actions/setup-dotnet@v5
        with:
          dotnet-version: '9.0.x'

      - name: Build .NET
        run: dotnet build --configuration Release

      # No inputs are needed - the version comes from the merged pull request's label. Optionally set
      # `version:` and `release-notes:` to override that.
      - name: Release
        id: release
        uses: cratis/release-action@v1

      - name: Remove any existing artifacts
        run: rm -rf ${{ env.NUGET_OUTPUT }}

      - name: Create NuGet packages
        if: ${{ steps.release.outputs.should-publish == 'true' }}
        run: dotnet pack --no-build --configuration Release -o ${{ env.NUGET_OUTPUT }} -p:PackageVersion=${{ steps.release.outputs.version }} -p:IncludeSymbols=true -p:SymbolPackageFormat=snupkg

      - name: Push NuGet packages
        if: ${{ steps.release.outputs.should-publish == 'true' }}
        run: dotnet nuget push --skip-duplicate '${{ env.NUGET_OUTPUT }}/*.nupkg' --api-key ${{ secrets.NUGET_API_KEY }} --source https://api.nuget.org/v3/index.json
```

## Permissions

Creating the GitHub release is a write to the repository, so the job's `GITHUB_TOKEN` needs `contents: write`.
Grant it at the workflow level, or on the job that runs the action:

```yml
permissions:
  contents: write
```

If your organization or repository defaults workflow permissions to read-only (the recommended hardening),
a workflow with no `permissions:` block cannot create the release and the run fails with a 403 - so declare
it explicitly rather than relying on the default. The action reads everything else it needs (pull requests,
releases, tags) through this same token. Reading is done entirely through the GitHub API, so no `fetch-depth`
or tag checkout is needed.

Closing resolved issues needs `issues: write`. For releases based on pull requests, grant `pull-requests: read`
so the action can verify the description against the merge time:

```yaml
permissions:
  contents: write
  issues: write
  pull-requests: read
```

Without permissions for issue closure, the release is still created; the action logs which issues were left
open and why. Without `pull-requests: read`, the action cannot read the pull request in a private repository: a
`push` run finds nothing to release, and a `pull_request` run leaves the issues open. Set `close-resolved-issues: false` to turn the behavior off.

## Release notes are the description at merge

The release notes are the description the pull request had when it was merged. A run triggered by closing the
pull request (`pull_request` with `types: [closed]`) already carries that description in its event. In every
other run - `push`, a batch, a schedule - the action reads the description from GitHub and checks that it was not
edited at or after the merge.

If it was edited, or GitHub cannot verify it, the action releases nothing: the run fails, the `reason` output is
`error`, and the message names the pull requests. GitHub does not offer the earlier description, so what to do
depends on the cause:

* If the lookup failed, run the workflow again.
* If the description was edited, review it and release with a [manual run](#manual-runs) that passes an explicit
  `version` and the reviewed text as `release-notes`. With a [release window](#batched-releases-opt-in), pending changes
  stay unreleased until you do.

Correct a description before you merge, or edit the published release afterwards.

## Closing the issues a release resolves

When the release notes say a release delivers an issue, the action closes that issue and comments with the
release tag.

Only the trailing parenthesized form is read - a note bullet **ending** in `(#123)`:

```markdown
## Fixed

- Roles declared with the constructor form are read (#2381)
```

That form is the whole of the contract, and everything looser is deliberately left alone:

| Written as | Read? | Why |
| ---------- | ----- | --- |
| `- Fixed it (#123)` | yes | the bullet says the release delivers it |
| `- Fixed it, see #123` | no | prose refers to an issue, it does not deliver it |
| `- Fixed it. Related: #123` | no | same - a mention is not a delivery |
| `- Fixed it (Cratis/Screenplay#32)` | no | another repository's, out of token reach |

A reference inside code - a fenced example, or an inline mention of the syntax itself - is being shown rather
than made, and is not read. These very notes are the reason: they document the form by writing it out, and the
number in that example belongs to an unrelated issue.

The issues are read from the notes as published, after HTML comments are removed, so a reference written only
inside a comment closes nothing. For notes sourced from pull requests, the action also checks that each issue
was named in the [description at merge](#release-notes-are-the-description-at-merge). A run triggered by closing
the pull request still publishes its notes when that check fails, but closes no issues and logs why. Notes supplied
manually with an explicit version do not need this check: they are used as given, so pass only text you have reviewed.

An issue that is already closed is left exactly as it was, and a number that turns out to be a pull request is
skipped - a release does not close a pull request.

## Showing the release notes in your application

The release notes are published as the GitHub release, which is where the action's job ends. An application that wants to show them to its own users - a "what's new" dialog, a releases page, an unread badge - keeps them in the repository and embeds them in the build. [`playbill-capture`](https://github.com/Cratis/Showrunner/blob/main/.github/actions/playbill-capture/README.md), from [Cratis Showrunner](https://github.com/Cratis/Showrunner), is the companion action for that.

For a `pull_request` event with a body, pass the event's body and the version decided by the release action:

```yaml
- name: Release
  id: release
  uses: cratis/release-action@v1

- name: Capture release notes
  if: steps.release.outputs.should-publish == 'true'
  uses: Cratis/Showrunner/.github/actions/playbill-capture@v2.19.0
  with:
    version: ${{ steps.release.outputs.version }}
    body: ${{ github.event.pull_request.body }}
    output: Source/Host/ReleaseNotes
    commit: true
```

A `push` event has no pull request body. The release action does not output the resolved notes, and its post
step publishes them at the end of the release job. With the default-branch `push` trigger (see
[Choosing a trigger](#choosing-a-trigger)), fetch the published body by tag in a dependent job and pass it to
Playbill as `body-file`. The capture job commits the notes, so it needs `contents: write`:

```yaml
jobs:
  release:
    runs-on: ubuntu-latest
    outputs:
      should-publish: ${{ steps.release.outputs.should-publish }}
      version: ${{ steps.release.outputs.version }}
      tag: ${{ steps.release.outputs.tag }}
    steps:
      - name: Release
        id: release
        uses: cratis/release-action@v1

  capture-notes:
    needs: release
    if: needs.release.outputs.should-publish == 'true'
    runs-on: ubuntu-latest
    permissions:
      contents: write
    steps:
      - uses: actions/checkout@v7

      - name: Read published release notes
        env:
          GH_TOKEN: ${{ github.token }}
          RELEASE_TAG: ${{ needs.release.outputs.tag }}
        run: |
          gh release view --repo "$GITHUB_REPOSITORY" --json body --jq '.body // ""' -- "$RELEASE_TAG" \
            > "$RUNNER_TEMP/playbill-body.md"

      - name: Capture release notes
        uses: Cratis/Showrunner/.github/actions/playbill-capture@v2.19.0
        with:
          version: ${{ needs.release.outputs.version }}
          body-file: ${{ runner.temp }}/playbill-body.md
          output: Source/Host/ReleaseNotes
          commit: true
```

This captures the notes after publication, so they are not part of artifacts already built in the release job.

Playbill writes the notes, and the images they refer to, to `<output>/<version>/<version>.md`, and can commit them. The `Cratis.Showrunner.Playbill` package then embeds that folder and serves it, and its React components show it. A repository that releases from several merged pull requests at once can aggregate them first. Everything is described in the [Playbill documentation](https://github.com/Cratis/Showrunner/blob/main/Documentation/Playbill/index.md).

## Choosing a trigger

Two triggers work, and the difference matters for repositories that accept **fork** pull requests:

* `on: pull_request` with `types: [closed]` - simplest, and fine when every pull request comes from a branch
  in the same repository. But a pull request from a **fork** runs with a **read-only** `GITHUB_TOKEN` (and no
  secrets), even on merge, so creating the release fails with a 403 and publishing steps have no credentials.
* `on: push` to the default branch - **recommended for public repositories or any repo that takes fork
  contributions.** A push to the default branch always runs with a full-permission token. The action finds the
  merged pull request (and its label) from the commit, so nothing else changes. This is how the action
  releases itself - see [`.github/workflows/release.yml`](./.github/workflows/release.yml).

```yml
on:
  push:
    branches: [main]

permissions:
  contents: write
  issues: write
  pull-requests: read

concurrency:
  group: release-${{ github.ref }}
  cancel-in-progress: false
```

No `paths:` filter is needed with either trigger: the action releases nothing unless the merged pull request
carries a release label, so unlabeled merges are already no-ops.

`cancel-in-progress: false` is not optional when moving to `push`. Under `pull_request` every run has its own
`github.ref` (`refs/pull/<number>/merge`), so a concurrency group keyed on it only ever cancels re-runs of the
same pull request. On `push` every merge shares `refs/heads/main`, so `cancel-in-progress: true` means the next
merge cancels the release in flight - possibly after it has tagged and cut the release but before it has
finished publishing.

## Manual runs

The action is built to run automatically on merges, but you can also trigger it by hand with a
`workflow_dispatch` that passes an explicit `version`. Leave `version` empty (or at the `0.0.0` placeholder the
publish templates ship) and the action releases nothing - it never cuts a `0.0.0` release from an unfilled
default. Pass a real version to force a release; pass `release-notes` too, or GitHub generates the notes. When a
manual run stands in for a merged pull request (for example after fixing conflicting labels in a `pull_request`-triggered
Publish workflow), pass that pull request's description as `release-notes`: a manual run has no pull request to read,
so the notes, and the issues they close, come only from that input.

## Inputs

| Property | Description | Default value | Required |
| -------- | ----------- | ------------- | -------- |
| github-token | Token for the GitHub API calls the action makes (reading pull requests, creating the release). | ${{ github.token }} | - |
| version | Version to release. When set to a real version it overrides working the version out from the pull request and its labels. Empty (or the `0.0.0` placeholder) means "work it out from the pull request" and never forces a release. | | - |
| release-notes | Release notes to use when creating the release. When omitted, GitHub's generated notes are used. | | - |
| tag-prefix | Prefix put in front of the version to form the release tag. | `v` | - |
| major-labels | Comma-separated label names that mean a major version bump. | `major` | - |
| minor-labels | Comma-separated label names that mean a minor version bump. | `minor` | - |
| patch-labels | Comma-separated label names that mean a patch version bump. | `patch` | - |
| no-release-labels | Comma-separated label names that mean a merged pull request deliberately publishes nothing. | `no-release` | - |
| close-resolved-issues | Whether to close the verified issues the release notes name as resolved. Needs `issues: write` and, for pull request notes, `pull-requests: read`. | `true` | - |
| defer-release | When `true`, the post step creates nothing and the main step supplies a decision for the finalize action. | `false` | - |

## Outputs

| Property | Description |
| -------- | ----------- |
| should-publish | Boolean telling whether or not a publish should be done |
| version | Version number to publish with |
| tag | The release tag (the version with the tag prefix, e.g. `v1.2.3`) |
| prerelease | Boolean telling whether or not it is a prerelease |
| isolated-for-pull-request | Boolean telling whether or not it should be an isolated release for the pull request only |
| previous-version | The version the new version was bumped from, or empty when there is no predecessor |
| reason | Why the action decided what it decided - see [Acting on the reason](#acting-on-the-reason) |
| released-version | The existing published release's unprefixed version on `already-released` (e.g. `1.2.4`), when a single release with a canonical stable version can be resolved. Empty otherwise. |
| released-tag | The existing published release's tag on `already-released` (e.g. `v1.2.4`), when `released-version` is set. Empty otherwise. |
| release-decision | Opaque, versioned payload for `Cratis/release-action/finalize`. Pass it unchanged. Empty unless `defer-release` is `true`. |

## Acting on the reason

`should-publish` on its own cannot be acted on. A run that publishes nothing is sometimes exactly right and
sometimes a mistake that quietly costs a release, and as a boolean the two are identical - both leave a green
run behind. The `reason` output says which it was.

| Reason | Meaning | Expected? |
| ------ | ------- | --------- |
| `release` | A release of the repository is being cut | published |
| `prerelease` | A prerelease artifact for a pull request is being published; no GitHub release | published |
| `no-pull-request` | No merged pull request for the commit - pushed straight to the branch | yes |
| `not-merged` | The pull request was closed without being merged | yes |
| `no-release` | The pull request was merged carrying the `no-release` label - a decision, not an omission | yes |
| `dependabot` | The pull request was raised by Dependabot | yes |
| `already-released` | A release already exists for this commit - publishing jobs can opt in to [resume at `released-version`](#re-running-a-release) | yes |
| `no-prerelease-version` | An open pull request that yields no prerelease | yes |
| `placeholder-version` | A manual run left at the `0.0.0` placeholder | yes |
| **`no-label`** | **Merged, but carries no version label - the release was lost** | **no** |
| **`error`** | **Working out the version failed, the pull request carries more than one release label, or its description [cannot be verified](#release-notes-are-the-description-at-merge) as it was at merge; the action failed closed** | **no** |

The two in bold are the ones worth failing a workflow over. Everything else is a legitimate reason to publish
nothing, and failing on those would cry wolf on every commit pushed straight to the branch.

```yml
  verify-published:
    # A merged pull request that publishes nothing is the failure mode that silently costs a release: the
    # release job succeeds, every publish job is skipped for want of should-publish, and the run reports green.
    if: always() && needs.release.result == 'success' && contains(fromJSON('["no-label", "error"]'), needs.release.outputs.reason)
    runs-on: ubuntu-latest
    needs: [release]
    steps:
      - name: Report that nothing was published
        run: |
          echo "::error::Nothing was published (reason: ${{ needs.release.outputs.reason }})."
          exit 1
```

For that to work the `release` job has to expose the output:

```yml
    outputs:
      reason: ${{ steps.release.outputs.reason }}
```

## Re-running a release

When a release already exists for the commit, the action returns `already-released` with `should-publish`
false. It does not bump the version, push a tag, or create a release. Workflows that do not opt in still skip
their publishing jobs as before.

To finish a partially failed publish, opt in by exposing `released-version` from the `release` job and using it
as the version for resumed publishing jobs:

```yml
  release:
    outputs:
      publish: ${{ steps.release.outputs.should-publish }}
      version: ${{ steps.release.outputs.version }}
      reason: ${{ steps.release.outputs.reason }}
      released-version: ${{ steps.release.outputs.released-version }}
  publish-nuget:
    needs: [release]
    if: needs.release.outputs.publish == 'true' || needs.release.outputs.released-version != ''
    env:
      VERSION: ${{ needs.release.outputs.publish == 'true' && needs.release.outputs.version || needs.release.outputs.released-version }}
```

- Make every resumed publisher safe to run again for a version that already exists. Use `--skip-duplicate`
  for NuGet, skip an npm version that already exists, and check for an existing mutable tag such as a Docker
  image tag before pushing it. A re-run of a fully successful publish may enter these jobs too.
- Keep side effects such as repository dispatches and notifications gated on `publish == 'true'` only.
- For `already-released`, make `verify-published` fail if `released-version` is empty. Otherwise verify that
  version in every registry instead of treating `already-released` as success.

In batch mode an already-released pending target that is not the latest stable release can trigger a resume on
each scheduled run. The same checks for existing versions apply.

A release run whose commit has different `.github/workflows` than the default branch - another pull request changed
workflows on the default branch after it started - cannot create the release: the `GITHUB_TOKEN` may not tag such a
commit and GitHub answers 403. The post stage fails saying so. Do not re-run it; run the Publish workflow with
`workflow_dispatch` from the current default branch, with the pull request's release notes.

## Concurrent runs

Two runs that start close together - two merges a minute apart, with a concurrency group that does not
serialize them - both read the same latest release and work out the same next version. Whichever creates its
release first owns that version. The other run's post stage finds the release pointing at another commit and
**fails**, naming the commit that claimed the version, instead of reporting success. Jobs that `need` the
release job then do not run, so nothing is published under a version that belongs to another commit.
Re-running the failed run works the version out again from the now-higher latest release.

A manual run given an explicit `version` that is already released for another commit fails the same way. A
re-run would ask for the same version again, so run it with a version that has not been released instead.

The race is detected in the post stage, after the steps of the same job have already run. Publish from jobs
that `need` the release job, or serialize the release workflow with a concurrency group that is not
per-pull-request (for example `group: release-${{ github.repository }}` with `cancel-in-progress: false`), so a
losing run cannot publish before it learns it lost.

## Deferred release (opt-in)

Set `defer-release: 'true'` to decide the version before verification and image publication but create the
GitHub release only afterward. The decide job works out the version once; `Cratis/release-action/finalize@v1`
uses that decision as-is. Use the **same action ref** for both actions.

The deferred post step creates nothing. The decide job only needs `contents: read` and `pull-requests: read`.
Finalize needs `contents: write` and, when closing resolved issues, `issues: write`.

**Required: serialize the entire workflow** in one repository-wide concurrency group that does not cancel an
in-flight run (`queue: max` or `cancel-in-progress: false`). The decide step fails, before anything is published,
when the decided tag or its published release already exists at another commit - for prereleases too. It cannot see another run that has
decided the same version but not finalized yet, so without the group two runs can decide the same version and
the losing run can publish images before finalize detects the race.

```yaml
# Required - see above.
concurrency:
  group: release-${{ github.repository }}
  cancel-in-progress: false

permissions: {}

jobs:
  decide:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions: { contents: read, pull-requests: read }
    outputs:
      should-publish: ${{ steps.release.outputs.should-publish }}
      version: ${{ steps.release.outputs.version }}
      tag: ${{ steps.release.outputs.tag }}
      reason: ${{ steps.release.outputs.reason }}
      release-decision: ${{ steps.release.outputs.release-decision }}
    steps:
      - id: release
        uses: cratis/release-action@v1
        with:
          defer-release: 'true'
      - if: contains(fromJSON('["no-label","error"]'), steps.release.outputs.reason)
        run: exit 1

  verify:
    needs: decide
    if: needs.decide.outputs.should-publish == 'true'
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      # Replace with your verification steps for this commit.
      - run: echo "Verify the release candidate"

  publish-images:
    needs: [decide, verify]
    if: needs.decide.outputs.should-publish == 'true'
    runs-on: ubuntu-latest
    timeout-minutes: 20
    env:
      VERSION: ${{ needs.decide.outputs.version }}
    steps:
      # Replace with your publisher and grant only the permissions it needs.
      - run: echo "Publish images for $VERSION"

  finalize:
    needs: [decide, verify, publish-images]
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions: { contents: write, issues: write }
    steps:
      - uses: cratis/release-action/finalize@v1
        with:
          release-decision: ${{ needs.decide.outputs.release-decision }}

  deploy:
    needs: [decide, finalize]
    runs-on: ubuntu-latest
    timeout-minutes: 15
    env:
      VERSION: ${{ needs.decide.outputs.version }}
    steps:
      # Replace with your deployment and grant only the permissions it needs.
      - run: echo "Deploy images for $VERSION"
```

### Upload and verify assets before publishing

When a release must stay unpublished until its assets are ready, keep the decide job and workflow-wide concurrency
above, and finalize twice with the same `release-decision`. The draft job hands the draft's `release-id` to the
publish job, so the publish step can only publish the draft that was verified. This is a complete workflow; the
`decide` job is the one from the example above:

```yaml
name: Release

on:
  push:
    branches: [main]

concurrency:
  group: release-${{ github.repository }}
  cancel-in-progress: false

permissions: {}

jobs:
  decide:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions: { contents: read, pull-requests: read }
    outputs:
      should-publish: ${{ steps.release.outputs.should-publish }}
      version: ${{ steps.release.outputs.version }}
      release-decision: ${{ steps.release.outputs.release-decision }}
    steps:
      - id: release
        uses: cratis/release-action@v1
        with:
          defer-release: 'true'
      # Without this, a forgotten label or a failed decision would skip every job below and the workflow would pass.
      - if: contains(fromJSON('["no-label","error"]'), steps.release.outputs.reason)
        run: exit 1

  draft:
    needs: decide
    if: needs.decide.outputs.should-publish == 'true'
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions: { contents: write }
    outputs:
      release-id: ${{ steps.draft.outputs.release-id }}
    steps:
      - id: draft
        uses: cratis/release-action/finalize@v1
        with:
          release-decision: ${{ needs.decide.outputs.release-decision }}
          draft: 'true'

  verify-assets:
    needs: [decide, draft]
    runs-on: ubuntu-latest
    timeout-minutes: 15
    permissions: { contents: read }
    env:
      RELEASE_ID: ${{ needs.draft.outputs.release-id }}
    steps:
      # Replace with the steps that upload, attest and verify the assets of the draft with this id.
      - run: echo "Verify the assets of release $RELEASE_ID"

  publish:
    needs: [decide, draft, verify-assets]
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions: { contents: write, issues: write }
    outputs:
      outcome: ${{ steps.publish.outputs.outcome }}
    steps:
      # An empty release-id must never reach finalize: it would be read as absent and fall back to creating a
      # public release without the verified assets.
      - name: Require the draft release id
        env:
          RELEASE_ID: ${{ needs.draft.outputs.release-id }}
        run: |
          if [ -z "$RELEASE_ID" ]; then
            echo "::error::The draft job produced no release-id; refusing to publish."
            exit 1
          fi
      - id: publish
        uses: cratis/release-action/finalize@v1
        with:
          release-decision: ${{ needs.decide.outputs.release-decision }}
          release-id: ${{ needs.draft.outputs.release-id }}

  # Runs only when the draft with the supplied id is public. With `release-id`, `already-released` means that same
  # release; any other result fails the publish job.
  announce:
    needs: [decide, publish]
    if: needs.publish.outputs.outcome == 'published-draft' || needs.publish.outputs.outcome == 'already-released'
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions: {}
    env:
      VERSION: ${{ needs.decide.outputs.version }}
    steps:
      # Replace with your deployment or announcement.
      - run: echo "Release $VERSION is public"
```

Action inputs cannot tell an absent input from an empty one, so finalize cannot reject `release-id: ''` itself; the
guard step above is what keeps an empty id from selecting the non-draft path. An explicit `draft: 'false'` without
`release-id` fails and points at the `release-id` input; omit `draft` to keep the behavior from before drafts existed.

1. Run `cratis/release-action/finalize` with `draft: 'true'` to create or reuse the draft. This does not close issues.
   It outputs the draft's `release-id`. If more than one draft exists for the tag (concurrent runs can leave
   several, including ones that target a branch), it fails naming their ids; delete all but the draft that will hold the verified assets and rerun.
2. Upload the assets and attest them while the release is still a draft. Use the authenticated GitHub API
   to upload by the `release-id` output.
3. Verify the assets and attestations. Use authenticated access to read the draft and its assets.
4. Only after verification succeeds, run finalize again with `release-id` set to that output (and no `draft`) to
   publish exactly that release and close its authorized resolved issues. Before publishing, finalize fetches the
   release by id, requires it to be a draft for the decided tag at the decided commit SHA and the only draft for that tag; it then creates the
   tag ref at that SHA without force (an existing tag is accepted only if it already resolves to that commit) and,
   after publishing, reads the tag back. If the draft was deleted or does not match, or another draft or published
   release points at the commit under any tag, finalize fails and never creates a public release in its place.
   A competing draft with no release tag is checked against its stored target. If that target cannot be resolved
   to a commit, finalize fails. `release-id` together with `draft: 'true'` is an input error.

A draft does not create its Git tag until publication. Check out the decided commit by SHA, not by tag, when
building or verifying assets. Public download URLs and `releases/latest` do not see the draft before publication.

If verification fails and leaves a draft behind, the decide step can select the same version for a later commit
because it does not see drafts. The earlier draft then blocks finalization. Fix the verification failure and rerun
only the failed jobs to use the same decision and reuse the draft. If you are abandoning that release, delete its
draft and rerun the workflow. If only the publish job failed, **re-run failed jobs**: the same `release-id` finds
the release already published at the decided commit, reports `already-released`, and finishes closing the
authorized issues. If the draft itself was deleted, rerun the whole workflow so a new decision and draft are made.

#### Prerequisite: tag rules

Protect release tags with a repository tag ruleset that blocks tag updates and deletions, and keep it enabled during
normal operation: the `release-id` flow relies on a tag, once created, staying where it is. The workflow's token only
needs to create tags. Recovery below needs a scoped bypass for the person doing it (a bypass actor limited to that
ruleset, removed afterwards), never turning the ruleset off.

#### Recovery

A message saying a release "needs manual attention" does not tell you what is wrong, and the release may even be
correct: the check that reported it can itself have failed. Nothing is repaired automatically. Verify first and
change nothing until you have:

1. Take the release id and tag from the error message, and open the release (`gh api repos/{owner}/{repo}/releases/<release-id>`).
   Note its `draft`, `tag_name` and `target_commitish`.
2. Read the commit the remote tag points at: `gh api repos/{owner}/{repo}/git/ref/tags/<tag>`, resolving an annotated
   tag to its commit. Compare it with the decided commit from the `decide` job.
3. Compare all three with the release decision: the release id must be the one the draft job produced, its
   `tag_name` must be the decided tag, and that tag must point at the decided commit. If the release with that id is
   public and all three match, it is correct. Do nothing to it; re-run the failed jobs so finalize finishes closing
   the authorized issues. A public release at the decided commit but under another tag is not correct.

**A public release is on the wrong tag or commit** (the release id is public, and its tag is not the decided tag or
does not point at the decided commit):

1. Turn the release back into a draft by editing it on the release page, keeping its assets. Delete it only if it is
   wrong and its assets can be rebuilt; never delete a release that is correct.
2. Delete the tag only after confirming that it points at the wrong commit, using the fully qualified ref so a
   branch with the same name is untouched: `git push origin --delete refs/tags/<tag>`, or
   `gh api -X DELETE repos/{owner}/{repo}/git/refs/tags/<tag>`. This needs the scoped ruleset bypass.
3. Rerun the whole workflow so a new decision and draft are made. To reuse the same draft instead, first confirm
   that its `tag_name` is the decided tag and its `target_commitish` is the decided commit SHA (edit the draft if
   not), then rerun the publish job; finalize rejects a draft whose tag or target does not match the decision.

**A failed publish left a tag behind** (the tag exists, and the release with the supplied id is still a draft):

1. If the tag points at the decided commit and the draft's `tag_name` and `target_commitish` are the decided tag and
   commit SHA, leave both and **re-run failed jobs**; the same `release-id` is accepted.
2. If the tag points at another commit, or no release will use it, delete it as above with the fully qualified ref
   (`git push origin --delete refs/tags/<tag>`), confirm first that no public release uses that tag, and rerun the
   publish job.

### Finalize inputs

| Input | Description | Default |
| ----- | ----------- | ------- |
| release-decision | Required. Pass the output from the decide job unchanged. | - |
| github-token | Token with `contents: write` and, if closing resolved issues, `issues: write`. | Workflow `GITHUB_TOKEN` |
| close-resolved-issues | Whether to close resolved issues authorized by the decide job. | `true` |
| draft | `true` creates or reuses the single draft for the tag without closing issues and outputs its `release-id`. Omitted behaves as finalize did before drafts existed (v1.7.x): no draft is looked up or published, and the public release is created. An explicit `false` fails unless `release-id` is set; use `release-id` to publish a draft. Cannot be combined with `release-id` when `true`. | empty |
| release-id | The `release-id` output of the draft step. Publishes exactly that release after verifying it is a draft for the decided tag and commit; fails without creating a release if it is missing or does not match. Required when `draft` is `'false'`. | empty |

Contract note: the finalize inputs are a published contract of this action. The prior manifest is
`finalize/action.yml` at v1.7.1 (no `draft` or `release-id` input) as amended by v1.8.0 (`draft` defaulting to
`'false'`, which also published matching drafts). This revision restores the v1.7.x behavior for callers that omit
`draft`; publishing a draft is only possible through `release-id`, and an explicit `draft: 'false'` without
`release-id` now fails with guidance instead of skipping. This repository has no conformance vectors for
the action contract; the specs under `Source/for_FinalizeRelease` are its executable checks.

### Finalize outputs

| Output | Description |
| ------ | ----------- |
| version | Decided version, or empty if no release was requested. |
| tag | Decided tag, or empty if no release was requested. |
| release-id | The id of the draft created or reused with `draft: 'true'`, or of the release published or recovered with `release-id`. Not set otherwise. |
| outcome | `created`, `draft-created`, `draft-exists` (a draft for the tag and commit was reused), `published-draft` (the draft named by `release-id` was published), `already-released` (the tag already releases the decided commit; with `release-id` it means the supplied release itself is already public at the decided tag and commit), `commit-already-released` (another release covers the commit; the decided tag was not published; never reported with `release-id`, which fails instead), or `not-requested`. |

The payload is opaque (base64-encoded gzip; inspect it with `base64 -d | gunzip`) and capped at 100,000 characters.
Finalize fails without creating anything if the payload is missing, malformed, from another repository, or of an
unsupported schema. A release decision is also rejected if the version is not canonical, the tag is not the
prefix plus version, or the target is not a full commit SHA. A pending release-window batch, a pull-request
prerelease (including isolated-for-pull-request), or an already-released decision produces `not-requested` if
passed to finalize. An explicit prerelease version can still request a GitHub release. With `defer-release`, a
`tag-prefix` may only hold letters, digits, `.`, `_`, `/` and `-`; the main step fails on any other prefix
before anything is published.

Finalize is idempotent: an existing published release for the same tag at the same commit is not recreated.
Without `draft: 'true'`, finalize still closes the resolved issues that the decision authorized, the published
release names and are still open (so a re-run after a failed closing finishes the job without commenting twice).
A release for the same tag at another commit fails with `VersionClaimedByAnotherCommit`. If a job fails,
**re-run failed jobs** to reuse the same payload,
particularly if images were already published. Re-running all jobs decides again; a finalized commit normally
reports `already-released`. A version that was decided but never finalized can be decided again even if its
images are already in a registry. A release created after a higher version was published, such as a late
finalize re-run, is not marked as the repository's latest release.

If a workflow change reaches the default branch between decide and finalize, GitHub can reject the tag with
`WorkflowsDifferFromDefaultBranch`. Run the publish workflow via `workflow_dispatch` from the current default
branch instead of retrying finalize with the old payload.

## Developing

The action runs from the bundle committed to `dist/`, so the bundle has to be rebuilt and committed whenever
the source changes - CI fails if `dist/` is out of date.

```shell
yarn install
yarn ci       # typecheck, lint, specs and build
yarn test     # specs only
```

Specs live next to the source in `for_*/when_*/` folders and follow the Cratis spec conventions.

## Releasing

This action releases itself. Label a pull request `major`, `minor` or `patch`, and when it is merged the
[Release workflow](./.github/workflows/release.yml) runs the action on the merge commit: it works out the next
version, creates the `vX.Y.Z` GitHub release, and moves the floating `vX` and `vX.Y` tags to it so that
consumers tracking `@v1` pick it up. A merge without one of those labels releases nothing.

The release tags point at a **lean commit** whose tree is only what is needed to run the action -
`action.yml`, `finalize/`, the `dist/` bundles, `LICENSE` and `README.md`. The source, specs and tooling
(about 4 MB, including the Yarn release) are not shipped to consumers. The lean commit is parented to the
merge commit, so its provenance is intact.

The first release bootstraps automatically from the highest existing version tag (a floating `v1`, say), so
versioning stays continuous rather than restarting from `0.0.0`. There is nothing to run by hand - no tags to
push and no version to bump manually.

## The Cratis ecosystem

This GitHub action powers the release pipelines across [Cratis](https://www.cratis.io) — free, MIT-licensed tools for building event-sourced and CQRS applications.

- **[Chronicle](https://github.com/Cratis/Chronicle)** — event-sourcing database and runtime. Orleans-based kernel, pluggable storage (MongoDB default; PostgreSQL, SQL Server, SQLite, in-memory), language-agnostic gRPC contracts. [Docs](https://www.cratis.io/chronicle/)
- **Chronicle clients** — first-class [.NET SDK](https://github.com/Cratis/Chronicle), plus [TypeScript](https://github.com/Cratis/Chronicle.TypeScript), [Kotlin/Java](https://github.com/Cratis/Chronicle.Kotlin), and [Elixir](https://github.com/Cratis/Chronicle.Elixir); [Python](https://github.com/Cratis/Chronicle.Python) coming soon (pre-alpha). AI agents connect through the [Chronicle MCP server](https://github.com/Cratis/Chronicle.Mcp).
- **[Arc](https://github.com/Cratis/Arc)** — opinionated CQRS framework for ASP.NET Core with commands, queries, validation, authorization, and TypeScript proxy generation. Works without event sourcing. [Docs](https://www.cratis.io/arc/)
- **[Components](https://github.com/Cratis/Components)** — React components aligned with Arc patterns. [Docs](https://www.cratis.io/components/)
- **[CLI](https://github.com/Cratis/cli) + Workbench** — inspect and diagnose Chronicle from the terminal or the browser. [Docs](https://www.cratis.io/cli/)
- **Model-first layer (experimental)** — [Studio](https://github.com/Cratis/Studio), [Screenplay](https://github.com/Cratis/Screenplay), [Stage](https://github.com/Cratis/Stage), [Scene](https://github.com/Cratis/Scene), [Prologue](https://github.com/Cratis/Prologue)
- **Supporting** — [Fundamentals](https://github.com/Cratis/Fundamentals), [Specifications](https://github.com/Cratis/Specifications), [Synopsis](https://github.com/Cratis/Synopsis), [Lens](https://github.com/Cratis/Lens), [Narrator](https://github.com/Cratis/Narrator), and free [AI tooling](https://github.com/Cratis/AI) (preview); [Ensemble](https://github.com/Cratis/Ensemble) coming soon (pre-release)
- **[Samples](https://github.com/Cratis/Samples)** — runnable event sourcing and CQRS samples for the whole stack

Everything Cratis publishes today is MIT licensed and free to use.

## Batched releases (opt-in)

The default `release-window: '0'` keeps single-PR releases unchanged. Set a positive
number of minutes to collect every merged PR since the latest stable release tag
on the default branch. The oldest pending merge starts the window; a busy branch
does not reset it. The target is the event SHA (the merge SHA for a PR event), so
check out and build that same commit.

```yaml
on:
  push:
    branches: [main]
  schedule:
    - cron: '7,22,37,52 * * * *'
  workflow_dispatch:
    inputs:
      version:
        default: '0.0.0'

concurrency:
  group: publish-${{ github.repository }}
  queue: max

# In the existing publish job, after checking out and building the target:
# - uses: cratis/release-action@v1
#   with:
#     release-window: '60'
#     hotfix-labels: 'hotfix'
```

A schedule is required to release pending changes after the window expires. Use
**one concurrency group shared by all triggers**, including PR events, and keep
`queue: max` so another run cannot claim the version concurrently. Do not cancel
an in-flight publish. No external state or sleeping job is used.

Before the window expires, `should-publish` is false with reason `batched`; an
empty range (including an older, already covered event) reports `nothing-pending`.
A PR labeled `hotfix` bypasses the wait, as does `workflow_dispatch` with an empty
or `0.0.0` version. Both release **all** pending changes, not just the trigger PR.
If a hotfix-triggered batch contains a major change, only the hotfix PR's own
merge run fails with reason `error`, naming the major PR. Other non-manual runs
warn and keep the changes pending with reason `batched`. Run Publish manually to
release everything, including that major. A real explicit version retains the
existing override.

Skipped batched decisions explain why in the main-step log and the step summary;
when waiting, they name the pending PRs and show the window's UTC expiry time.
To release pending changes now, run Publish with `workflow_dispatch` and leave the
version empty or set it to `0.0.0`.

The highest intent wins across PRs (`major` > `minor` > `patch`); multiple intents
on a single PR are an error. Dependabot and `no-release` PRs are excluded, and
revert pairs cancel out (a revert of a revert restores the original notes). A revert counts only when the
[description at merge](#release-notes-are-the-description-at-merge) says so. If that cannot be verified, all
the changes stay pending, and the run fails once a release is due. A revert that only concerns Dependabot or
`no-release` PRs changes nothing and is not checked.
Unlabeled PRs contribute notes but no bump, with a warning naming each PR; if none
has an intent the reason is `no-label` and the changes stay pending. One PR keeps
its body verbatim; several PRs combine their Summary sections or unheaded lead
paragraphs into one initial Summary, then merge Added, Changed, Fixed, Removed,
Security and Deprecated sections, preserving whole bullets and their trailing
issue references. Reference-link definitions are kept once per label; a duplicate
label keeps the first definition and produces a warning. The `pull-requests`
output is a CSV of the included PR numbers, also shown in the step summary.

History is read through the GitHub API, so a shallow checkout is sufficient. If
the last release tag is not on the target's first-parent history, the action warns
and falls back to the existing single-PR behavior. Repositories without any
release or version tag inspect up to 250 first-parent commits, falling back with a
warning if that limit does not reach the root.
