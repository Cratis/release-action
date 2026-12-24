// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { SemVer } from 'semver';

import { AggregatedReleaseNotes } from './AggregatedReleaseNotes';
import { IPendingPullRequests } from './IPendingPullRequests';
import { IActionContext } from './IActionContext';
import { IInputs } from './IInputs';
import { ILogger } from './ILogger';
import { IPullRequests, MergeTimeDescription } from './IPullRequests';
import { IReleaseDecisions } from './IReleaseDecisions';
import { IVersions } from './IVersions';
import { ReleaseDecision, nothingToRelease } from './ReleaseDecision';
import { ReleaseNotes } from './ReleaseNotes';
import { ResolvedIssues } from './ResolvedIssues';
import { PullRequest, isFromDependabot, isMerged } from './PullRequest';
import { VersionInfo } from './VersionInfo';

/**
 * The main step of the action. Works out which version - if any - this run should produce, and records that
 * decision for the post step to act on.
 */
export class HandleVersion {
    private readonly _descriptionsAtMerge = new Map<number, MergeTimeDescription>();

    constructor(
        readonly _pullRequests: IPullRequests,
        readonly _versions: IVersions,
        readonly _decisions: IReleaseDecisions,
        readonly _inputs: IInputs,
        readonly _context: IActionContext,
        readonly _logger: ILogger,
        readonly _pending?: IPendingPullRequests) {
    }

    async run(): Promise<ReleaseDecision> {
        let decision: ReleaseDecision;

        try {
            decision = await this.decide();
        } catch (ex) {
            this._logger.error('Something went wrong while working out the version to release.');
            this._logger.error(ex);
            decision = nothingToRelease('error');
        }

        this._decisions.record(decision);
        return decision;
    }

    private async decide(): Promise<ReleaseDecision> {
        if (this.shouldBatch()) {
            return await this.decideFromPendingPullRequests();
        }
        if (this._inputs.version) return this.decideFromExplicitVersion(this._inputs.version);
        return await this.decideFromPullRequest();
    }

    private shouldBatch(): boolean {
        const manualBatch = this._context.eventName === 'workflow_dispatch' && this._inputs.version === '0.0.0';
        return (this._inputs.releaseWindow ?? 0) > 0 && (!this._inputs.version || manualBatch);
    }

    private async decideFromPendingPullRequests(): Promise<ReleaseDecision> {
        const eventPullRequest = this._context.payload.pull_request as unknown as PullRequest | undefined;
        if (eventPullRequest && !isMerged(eventPullRequest)) return await this.decideFromPullRequest();
        const upper = eventPullRequest?.merge_commit_sha ?? this._context.sha;
        if (!this._pending) throw new Error('Pending pull request collection is unavailable.');
        const pending = await this._pending.get(upper);
        if (pending.fallback) return await this.decideFromPullRequest();

        const { owner, repo } = this._context.repo;
        const repository = `${owner}/${repo}`;
        const { pullRequests, unverifiedReverts } = await this.withVerifiedReverts(pending.pullRequests, repository);
        const included = AggregatedReleaseNotes.included(pullRequests, repository, this._inputs);
        if (!included.length) return this.skipPending(included, 'nothing-pending', 'Nothing is pending for release since the latest stable release tag.');
        this.warnForMissingLabels(included);
        const intents = included.flatMap(pullRequest => AggregatedReleaseNotes.intents(pullRequest, this._inputs));
        const bump = (['major', 'minor', 'patch'] as const).find(intent => intents.includes(intent));
        if (!bump) return this.skipPending(included, 'no-label', `Pending PRs ${this.pendingNumbers(included)}: none carries a release intent - nothing will be released.`);

        const held = this.holdPending(included, eventPullRequest);
        if (held) return held;
        return await this.decideBatchVersion(included, unverifiedReverts, bump, upper);
    }

    private holdPending(included: PullRequest[], eventPullRequest: PullRequest | undefined): ReleaseDecision | undefined {
        const manual = this._context.eventName === 'workflow_dispatch';
        const hotfix = included.some(pullRequest => this.isHotfix(pullRequest));
        const major = included.find(pullRequest => AggregatedReleaseNotes.intents(pullRequest, this._inputs).includes('major'));
        if (manual) return undefined;
        if (hotfix && major) return this.holdHotfix(included, eventPullRequest, major.number);
        if (!hotfix && !this.windowElapsed(included)) {
            return this.skipPending(included, 'batched', this.waitingForWindow(included, this.pendingNumbers(included)));
        }
        return undefined;
    }

    private holdHotfix(included: PullRequest[], eventPullRequest: PullRequest | undefined, major: number): ReleaseDecision {
        const failureMessage = `A major change is pending (#${major}); hotfix releases cannot include it. Run Publish manually (workflow_dispatch) to release it.`;
        // Only the hotfix's own merge run fails; later runs keep the same range pending with a warning.
        if (!this.isHotfixMerge(included, eventPullRequest)) {
            this._logger.warn(failureMessage);
            return this.skipPending(included, 'batched', failureMessage);
        }
        this._logger.error(failureMessage);
        return { ...this.skipPending(included, 'error', failureMessage), failureMessage };
    }

    private async decideBatchVersion(included: PullRequest[], unverifiedReverts: PullRequest[], bump: 'major' | 'minor' | 'patch', upper: string): Promise<ReleaseDecision> {
        if (!this._versions.nextVersionFor) throw new Error('Batch version selection is unavailable.');
        const versionInfo = await this._versions.nextVersionFor(bump, upper);
        if (!versionInfo.version) {
            const reason = versionInfo.reason ?? 'no-label';
            const explanation = reason === 'already-released'
                ? `A release already exists for commit '${upper}' - pending PRs ${this.pendingNumbers(included)} will not be released again.`
                : `Pending PRs ${this.pendingNumbers(included)} will not be released (reason: ${reason}).`;
            return { ...this.skipPending(included, reason, explanation), ...this.releasedOf(versionInfo) };
        }
        const reverts = unverifiedReverts.filter(revert => !included.some(({ number }) => number === revert.number));
        const verified = await this.withDescriptionsAtMerge([...included, ...reverts]);
        if ('failureMessage' in verified) {
            return { ...this.skipPending(included, 'error', verified.failureMessage), failureMessage: verified.failureMessage };
        }
        const releaseNotes = AggregatedReleaseNotes.merge(verified.pullRequests, this._logger);
        return {
            shouldPublish: true,
            shouldCreateRelease: true,
            version: versionInfo.version.version,
            tag: this.tagFor(versionInfo.version.version),
            isPrerelease: false,
            isIsolatedForPullRequest: false,
            releaseNotes,
            allowedIssueClosures: await this.issueClosuresFrom(verified.pullRequests),
            previousVersion: versionInfo.previousVersion,
            targetCommitish: upper,
            reason: 'release',
            pullRequests: included.map(pullRequest => pullRequest.number)
        };
    }

    private skipPending(included: PullRequest[], reason: Parameters<typeof nothingToRelease>[0], explanation: string): ReleaseDecision {
        this._logger.info(explanation);
        return { ...nothingToRelease(reason), pullRequests: included.map(pullRequest => pullRequest.number), explanation };
    }

    private pendingNumbers(included: PullRequest[]): string {
        return included.map(pullRequest => `#${pullRequest.number}`).join(', ');
    }

    private warnForMissingLabels(pullRequests: PullRequest[]): void {
        for (const pullRequest of pullRequests) {
            if (!AggregatedReleaseNotes.intents(pullRequest, this._inputs).length) {
                this._logger.warn(`PR #${pullRequest.number}: No release related labels associated with the pull request.`);
            }
        }
    }

    private isHotfixMerge(included: PullRequest[], eventPullRequest: PullRequest | undefined): boolean {
        const ownPullRequest = eventPullRequest ?? (this._context.eventName === 'push'
            ? included.find(pullRequest => pullRequest.merge_commit_sha === this._context.sha) : undefined);
        return ownPullRequest !== undefined && this.isHotfix(ownPullRequest);
    }

    private isHotfix(pullRequest: PullRequest): boolean {
        return pullRequest.labels.some(label => (this._inputs.hotfixLabels ?? ['hotfix']).includes(label.name ?? ''));
    }

    private windowElapsed(pullRequests: PullRequest[]): boolean {
        const times = pullRequests.map(pullRequest => Date.parse(pullRequest.merged_at ?? ''));
        if (times.some(time => !Number.isFinite(time))) throw new Error('A pending pull request has no valid merge timestamp.');
        return Date.now() - Math.min(...times) >= (this._inputs.releaseWindow ?? 0) * 60_000;
    }

    private waitingForWindow(pullRequests: PullRequest[], pendingNumbers: string): string {
        const oldest = Math.min(...pullRequests.map(pullRequest => Date.parse(pullRequest.merged_at ?? '')));
        const window = this._inputs.releaseWindow ?? 0;
        const elapses = new Date(oldest + window * 60_000).toISOString();
        return `Pending PRs ${pendingNumbers}: oldest merge ${new Date(oldest).toISOString()}; the ${window}-minute release window elapses at ${elapses}. `
            + 'A scheduled Publish run after that time releases them, or run workflow_dispatch with version 0.0.0 (or empty) to release them now. '
            + 'A hotfix label bypasses the window.';
    }

    private decideFromExplicitVersion(version: string): ReleaseDecision {
        // `0.0.0` is the placeholder default shipped in the `workflow_dispatch` inputs of the publish
        // templates. It is never a version anyone means to release - the first real release bumps up from
        // `0.0.0` to `0.0.1`/`0.1.0`/`1.0.0`. Treating it as nothing-to-release means a manual run left at the
        // default can never cut a bogus `0.0.0` release; provide a real version to force one.
        if (version === '0.0.0') {
            this._logger.info(
                "The version input is the placeholder '0.0.0' - nothing will be released. Provide a real version to force a release.");
            return nothingToRelease('placeholder-version');
        }

        const semanticVersion = new SemVer(version);
        this._logger.info(`Using explicitly set version number '${semanticVersion.version}'.`);

        const releaseNotes = this._inputs.releaseNotes.trim();
        if (releaseNotes === '') {
            this._logger.info('No release notes provided - GitHub will generate them for the release.');
        }

        return {
            shouldPublish: true,
            shouldCreateRelease: true,
            version: semanticVersion.version,
            tag: this.tagFor(semanticVersion.version),
            isPrerelease: semanticVersion.prerelease.length > 0,
            isIsolatedForPullRequest: false,
            releaseNotes,
            allowedIssueClosures: this._inputs.closeResolvedIssues ? ResolvedIssues.in(ReleaseNotes.withoutComments(releaseNotes)) : [],
            previousVersion: '',
            targetCommitish: this._context.sha,
            reason: semanticVersion.prerelease.length > 0 ? 'prerelease' : 'release'
        };
    }

    private async decideFromPullRequest(): Promise<ReleaseDecision> {
        const pullRequest = await this.getPullRequest();
        if (!pullRequest) return nothingToRelease('no-pull-request');

        if (isFromDependabot(pullRequest)) {
            this._logger.info(
                `Pull request #${pullRequest.number} is from Dependabot (${pullRequest.user?.login}) - nothing will be released for it.`);
            return nothingToRelease('dependabot');
        }

        const versionInfo = await this._versions.getNextVersionFor(pullRequest);
        const version = versionInfo.version;

        // `getNextVersionFor` knows which of the no-release paths it took; anything it did not name is a
        // merged pull request that carried no label, which is the one worth failing a workflow over.
        if (!version) return { ...nothingToRelease(versionInfo.reason ?? 'no-label'), ...this.releasedOf(versionInfo) };

        const verified = versionInfo.isPrerelease || this.isFromItsClosingEvent(pullRequest)
            ? { pullRequests: [pullRequest] }
            : await this.withDescriptionsAtMerge([pullRequest]);
        if ('failureMessage' in verified) {
            const { failureMessage } = verified;
            return { ...nothingToRelease('error'), failureMessage, explanation: failureMessage };
        }
        const [released] = verified.pullRequests;

        return {
            shouldPublish: true,

            // A prerelease is an artifact belonging to a pull request, not a release of the repository.
            shouldCreateRelease: !versionInfo.isPrerelease,
            version: version.version,
            tag: this.tagFor(version.version),
            isPrerelease: versionInfo.isPrerelease,
            isIsolatedForPullRequest: versionInfo.isIsolatedForPullRequest,
            releaseNotes: released.body ?? '',
            allowedIssueClosures: versionInfo.isPrerelease ? [] : await this.issueClosuresFrom([released]),
            previousVersion: versionInfo.previousVersion,
            targetCommitish: pullRequest.merge_commit_sha ?? this._context.sha,
            reason: versionInfo.isPrerelease ? 'prerelease' : 'release'
        };
    }

    private releasedOf({ released }: VersionInfo): Pick<ReleaseDecision, 'releasedVersion' | 'releasedTag'> {
        return released ? { releasedVersion: released.version, releasedTag: released.tag } : {};
    }

    /**
     * Whether the pull request is the one the event that closed it carried. That payload is a snapshot taken at
     * the merge, so its description needs no further check - also when the run starts late or is run again.
     */
    private isFromItsClosingEvent(pullRequest: PullRequest): boolean {
        const { action, pull_request } = this._context.payload;
        return action === 'closed' && (pull_request as unknown as PullRequest | undefined) === pullRequest;
    }

    /**
     * Replaces each description with the one the pull request had when it was merged. Anything read from GitHub
     * later may have been edited since, and release notes must be what was merged - so if any of the descriptions
     * cannot be verified, nothing may be released from them.
     */
    private async withDescriptionsAtMerge(pullRequests: PullRequest[]): Promise<{ pullRequests: PullRequest[] } | { failureMessage: string }> {
        const verified: PullRequest[] = [];
        const problems: string[] = [];
        for (const pullRequest of pullRequests) {
            const description = await this.getDescriptionAtMerge(pullRequest.number);
            if ('unavailableReason' in description) problems.push(`PR #${pullRequest.number}: ${description.unavailableReason}`);
            else verified.push({ ...pullRequest, body: description.body });
        }
        if (!problems.length) return { pullRequests: verified };

        const failureMessage = `Cannot verify the release notes as they were at merge (${problems.join('; ')}) - nothing will be released. `
            + 'If a lookup failed, run the workflow again. Otherwise run Publish manually (workflow_dispatch) with an explicit version '
            + 'and reviewed text in the release-notes input.';
        this._logger.error(failureMessage);
        return { failureMessage };
    }

    /**
     * A revert takes another pull request out of the release, so it only counts when the description said so at
     * merge. A revert that cannot be verified is not applied: both pull requests stay pending, and the revert is
     * returned so that nothing is released until someone has looked at it.
     */
    private async withVerifiedReverts(pending: PullRequest[], repository: string): Promise<{ pullRequests: PullRequest[]; unverifiedReverts: PullRequest[] }> {
        const pullRequests = [...pending];
        const unverifiedReverts: PullRequest[] = [];
        for (const revert of AggregatedReleaseNotes.reverts(pending, repository)) {
            const description = await this.getDescriptionAtMerge(revert.number);
            const isVerified = 'body' in description;
            const read = { ...revert, body: isVerified ? description.body : '' };
            pullRequests[pending.indexOf(revert)] = read;
            if (!isVerified) unverifiedReverts.push(read);
        }
        return { pullRequests, unverifiedReverts };
    }

    private async getDescriptionAtMerge(number: number): Promise<MergeTimeDescription> {
        const known = this._descriptionsAtMerge.get(number);
        if (known) return known;

        const description = await this._pullRequests.getDescriptionAtMerge(number);
        this._descriptionsAtMerge.set(number, description);
        return description;
    }

    private async issueClosuresFrom(pullRequests: PullRequest[]): Promise<number[]> {
        if (!this._inputs.closeResolvedIssues) return [];

        const allowed = new Set<number>();
        for (const pullRequest of pullRequests) {
            for (const issue of await this.issueClosuresFor(pullRequest)) allowed.add(issue);
        }
        return [...allowed];
    }

    private async issueClosuresFor(pullRequest: PullRequest): Promise<number[]> {
        const candidates = ResolvedIssues.in(ReleaseNotes.withoutComments(pullRequest.body ?? ''));
        if (!candidates.length) return [];

        const description = await this.getDescriptionAtMerge(pullRequest.number);
        if ('unavailableReason' in description) {
            const issues = candidates.map(issue => `#${issue}`).join(', ');
            this._logger.warn(`PR #${pullRequest.number}: cannot authorize closing ${issues} because ${description.unavailableReason}.`);
            return [];
        }

        const atMerge = new Set(ResolvedIssues.in(ReleaseNotes.withoutComments(description.body)));
        return candidates.filter(issue => atMerge.has(issue));
    }

    private tagFor(version: string): string {
        return `${this._inputs.tagPrefix}${version}`;
    }

    private async getPullRequest() {
        const merged = await this._pullRequests.getMergedPullRequest();
        if (merged) return merged;

        this._logger.info('No merged pull request found - falling back to the pull request of the current event.');

        const current = await this._pullRequests.getCurrentPullRequest();
        if (!current) this._logger.info('There is no pull request to work out a version from.');

        return current;
    }
}
