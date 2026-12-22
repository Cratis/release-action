import { IActionContext } from './IActionContext';
import { IIssues } from './IIssues';
import { ILogger } from './ILogger';
import { IReleaseDecisions } from './IReleaseDecisions';
import { IReleases } from './IReleases';
import { ReleaseAlreadyExistsForCommit } from './ReleaseAlreadyExistsForCommit';
import { ReleaseDecision } from './ReleaseDecision';
import { ReleaseDraft } from './ReleaseDraft';
import { ReleaseNotes } from './ReleaseNotes';
import { ReleaseOutcome } from './ReleaseOutcome';
import { ReleaseSummary } from './ReleaseSummary';
import { ResolvedIssues } from './ResolvedIssues';
import { VersionClaimedByAnotherCommit } from './VersionClaimedByAnotherCommit';

/** What a run was asked to do about drafts. */
export type ReleaseOptions = {
    /**
     * `true` to create or reuse a draft. Omitted keeps the behavior from before drafts existed. An explicit `false`
     * is only accepted together with `releaseId`.
     */
    draft?: boolean;

    /** The id of the draft to publish. */
    releaseId?: number;
};

/** The outcome of a run and the id of the draft it created, reused or published, when there is one. */
export type ReleaseResult = {
    outcome: ReleaseOutcome;
    releaseId?: number;
};

/**
 * Creates the GitHub release in the post step or finalize action, using the decision the main step recorded.
 *
 * It never works the version out for itself: the main step is the single place that decides whether anything
 * should be released at all, and this step only carries that decision out.
 */
export class HandleRelease {

    constructor(
        readonly _releases: IReleases,
        readonly _decisions: IReleaseDecisions,
        readonly _issues: IIssues,
        readonly _context: IActionContext,
        readonly _logger: ILogger,
        readonly _closeResolvedIssues: boolean = true,
        readonly _deferred: boolean = false) {
    }

    async run(options: ReleaseOptions = {}): Promise<ReleaseOutcome> {
        return (await this.runDetailed(options)).outcome;
    }

    /**
     * Runs like `run`, and also reports the id of the draft the run created, reused or published.
     *
     * `draft: true` creates or reuses the single draft for the tag. `releaseId` publishes exactly that release.
     * With neither, the release is created as the post step and finalize before drafts existed did: no draft is
     * looked up or published, whatever drafts exist.
     */
    async runDetailed({ draft, releaseId }: ReleaseOptions = {}): Promise<ReleaseResult> {
        if (draft === true && releaseId !== undefined) {
            throw new Error("The 'release-id' input publishes an existing draft and cannot be combined with draft: 'true'.");
        }

        if (draft === false && releaseId === undefined) {
            throw new Error("An explicit draft: 'false' without the 'release-id' input does not publish a draft. To publish the draft verified earlier, set the 'release-id' input to the draft step's 'release-id' output; to keep the behavior from before drafts existed, omit the 'draft' input.");
        }

        if (this._deferred) {
            this._logger.info('Release creation is deferred - the finalize action (Cratis/release-action/finalize) creates the release from the release-decision output.');
            return { outcome: 'deferred' };
        }

        const decision = this._decisions.read();
        if (!decision) {
            this._logger.info('The main step did not record a release decision - no release will be created.');
            return { outcome: 'not-requested' };
        }

        if (!decision.shouldCreateRelease) {
            const reason = decision.reason ? ` (reason: ${decision.reason})` : '';
            this._logger.info(`The main step decided that no GitHub release should be created for this run${reason}.`);
            return { outcome: 'not-requested' };
        }

        return this.handleRelease(decision, { draft, releaseId });
    }

    private async handleRelease(decision: ReleaseDecision, { draft, releaseId }: ReleaseOptions): Promise<ReleaseResult> {
        const targetCommitish = decision.targetCommitish || this._context.sha;
        if (releaseId !== undefined) return this.publishRelease(decision, targetCommitish, releaseId);

        const tag = decision.tag;
        const existingTarget = await this._releases.targetOf(tag);
        if (existingTarget !== undefined) {
            return this.handlePublishedRelease(decision, existingTarget, targetCommitish, draft === true);
        }

        if (draft === true) return this.createOrReuseDraft(decision, targetCommitish);

        if (await this._releases.existsForSha(targetCommitish, false)) {
            this._logger.warn(`A release for commit '${targetCommitish}' already exists - skipping.`);
            return { outcome: 'commit-already-released' };
        }

        return this.createRelease(decision, targetCommitish);
    }

    private async handlePublishedRelease(decision: ReleaseDecision, existingTarget: string, targetCommitish: string, draftRequested: boolean): Promise<ReleaseResult> {
        const tag = decision.tag;
        // A parallel run may have used this version. A rerun can only accept a release at the decided commit.
        if (existingTarget !== targetCommitish) {
            throw new VersionClaimedByAnotherCommit(tag, existingTarget, targetCommitish);
        }

        this._logger.warn(`A release for '${tag}' already exists for this commit - skipping.`);
        if (!draftRequested) await this.closeIssuesResolvedByExistingRelease(tag, decision);
        return { outcome: 'already-released' };
    }

    private async createOrReuseDraft(decision: ReleaseDecision, targetCommitish: string): Promise<ReleaseResult> {
        const draft = await this.matchingDraftFor(decision.tag, targetCommitish);
        if (draft) return { outcome: 'draft-exists', releaseId: draft.id };

        if (await this._releases.existsForSha(targetCommitish, false)) {
            this._logger.warn(`A release for commit '${targetCommitish}' already exists - skipping.`);
            return { outcome: 'commit-already-released' };
        }

        return this.createRelease(decision, targetCommitish, true);
    }

    /**
     * Publishes the release with exactly this id, never a different one and never a new one: when the release is
     * gone or is not the decided tag at the decided commit, creating a public release would ship without the
     * assets verified on the draft. Anything but publishing that draft fails, except a rerun finding the same id
     * already public at the decided tag and commit, which reports `already-released` with that id.
     */
    private async publishRelease(decision: ReleaseDecision, targetCommitish: string, releaseId: number): Promise<ReleaseResult> {
        const tag = decision.tag;
        const release = await this.verifiedRelease(tag, targetCommitish, releaseId);
        if (!release.draft) return this.recoverPublishedRelease(decision, targetCommitish, releaseId);

        const drafts = await this._releases.draftsFor(tag);
        const listed = drafts.find(draft => draft.id === releaseId);
        if (!listed) {
            throw new Error(`Release ${releaseId} is a draft for '${tag}' but is not among the draft releases listed for that tag - not publishing it.`);
        }
        if (listed.tag !== release.tag || listed.targetCommitish.toLowerCase() !== release.targetCommitish.toLowerCase()) {
            throw new Error(`The draft listing for '${tag}' (tag '${listed.tag}', target '${listed.targetCommitish}') does not match release ${releaseId} (tag '${release.tag}', target '${release.targetCommitish}') - not publishing it.`);
        }
        this.rejectAmbiguousDrafts(tag, drafts);

        if (await this._releases.existsForSha(targetCommitish, false, true, releaseId)) {
            throw new ReleaseAlreadyExistsForCommit(`Another release already exists for commit '${targetCommitish}', so draft release ${releaseId} for '${tag}' was not published.`);
        }

        this._logger.info(`Publishing draft release '${tag}' (ID ${releaseId}).`);
        const draft: ReleaseDraft = { id: releaseId, tag, targetCommitish };
        const publishedNotes = await this._releases.publishDraft(draft, decision.isPrerelease);
        await this.closeIssuesResolvedByExistingRelease(tag, decision, publishedNotes);
        return { outcome: 'published-draft', releaseId };
    }

    private async verifiedRelease(tag: string, targetCommitish: string, releaseId: number): Promise<ReleaseSummary> {
        const release = await this._releases.releaseById(releaseId);
        if (!release) {
            throw new Error(`Release ${releaseId} was not found - it may have been deleted. Not creating a release for '${tag}' in its place.`);
        }

        if (release.tag !== tag) {
            throw new Error(`Release ${releaseId} is for tag '${release.tag}', not the decided tag '${tag}' - not publishing it.`);
        }

        // A published release's stored target proves nothing about its tag; recovery checks the tag itself.
        if (release.draft && release.targetCommitish.toLowerCase() !== targetCommitish.toLowerCase()) {
            throw new VersionClaimedByAnotherCommit(tag, release.targetCommitish, targetCommitish);
        }

        return release;
    }

    /**
     * A rerun after the publish succeeded. The stored target of a published release proves nothing about its tag,
     * so the tag ref itself must still be at the decided commit before the closing of issues is recovered.
     */
    private async recoverPublishedRelease(decision: ReleaseDecision, targetCommitish: string, releaseId: number): Promise<ReleaseResult> {
        const tag = decision.tag;
        const tagged = await this._releases.tagTargetOf(tag);
        if (tagged === undefined) throw new Error(`Release ${releaseId} is published but tag '${tag}' does not exist.`);
        if (tagged.toLowerCase() !== targetCommitish.toLowerCase()) {
            throw new VersionClaimedByAnotherCommit(tag, tagged, targetCommitish);
        }

        this._logger.warn(`Release '${tag}' (ID ${releaseId}) is already published for this commit - skipping.`);
        await this.closeIssuesResolvedByExistingRelease(tag, decision);
        return { outcome: 'already-released', releaseId };
    }

    private async matchingDraftFor(tag: string, targetCommitish: string): Promise<ReleaseDraft | undefined> {
        // Every same-tag draft counts, including ones targeting a branch: any of them may hold the verified assets.
        const drafts = await this._releases.draftsFor(tag);
        this.rejectAmbiguousDrafts(tag, drafts);

        const [draft] = drafts;
        if (!draft) return undefined;
        if (!/^[0-9a-f]{40}$/i.test(draft.targetCommitish)) {
            throw new Error(`Draft release '${tag}' (ID ${draft.id}) targets '${draft.targetCommitish}', not a full commit SHA. Delete it and run again.`);
        }
        if (draft.targetCommitish.toLowerCase() !== targetCommitish.toLowerCase()) {
            throw new VersionClaimedByAnotherCommit(tag, draft.targetCommitish, targetCommitish);
        }
        return draft;
    }

    /** Concurrent runs can each create a draft. Which one holds the verified assets cannot be told from here. */
    private rejectAmbiguousDrafts(tag: string, drafts: ReleaseDraft[]): void {
        if (drafts.length > 1) {
            throw new Error(`Found ${drafts.length} draft releases for '${tag}' (IDs ${drafts.map(draft => draft.id).join(', ')}). Delete the extra drafts, keeping the one with the verified assets, and run again.`);
        }
    }

    private async createRelease(decision: ReleaseDecision, targetCommitish: string, draft: boolean = false): Promise<ReleaseResult> {
        const tag = decision.tag;
        const releaseKind = draft ? 'draft release' : 'release';
        this._logger.info(`Creating ${releaseKind} '${tag}' for commit '${targetCommitish}'.`);

        const notes = ReleaseNotes.withoutComments(decision.releaseNotes);

        const releaseId = await this._releases.create({
            tag,
            name: `Release ${tag}`,
            notes,

            // With no notes of our own, let GitHub compose them from the merged pull requests rather than
            // cutting a release with an empty body. A description holding nothing but the template's comment
            // counts as no notes.
            generateNotes: notes.trim() === '',
            isPrerelease: decision.isPrerelease,
            targetCommitish,
            ...(draft ? { draft } : {})
        });

        if (draft) {
            this._logger.info('GitHub draft release created.');
            return { outcome: 'draft-created', ...(releaseId === undefined ? {} : { releaseId }) };
        }

        this._logger.info('GitHub release created.');

        await this.closeResolvedIssues(tag, ResolvedIssues.in(notes), decision.allowedIssueClosures);
        return { outcome: 'created' };
    }

    /**
     * A re-run after closing issues failed must still close them; closing a closed issue is a no-op. Only issues
     * the published release also names are closed, so a re-run with different notes cannot close an issue the
     * release never mentioned.
     */
    private async closeIssuesResolvedByExistingRelease(tag: string, decision: ReleaseDecision, publishedNotes?: string): Promise<void> {
        if (!this._closeResolvedIssues) {
            return;
        }

        const decided = ResolvedIssues.in(ReleaseNotes.withoutComments(decision.releaseNotes));
        if (decided.length === 0) {
            return;
        }

        try {
            publishedNotes ??= await this._releases.notesOf(tag);
        } catch (ex) {
            this._logger.warn(ex);
        }

        if (publishedNotes === undefined) {
            this._logger.warn(`Could not read the notes of release '${tag}' - leaving its resolved issues as they are.`);
            return;
        }

        const named = new Set(ResolvedIssues.in(ReleaseNotes.withoutComments(publishedNotes)));
        const unnamed = decided.filter(issue => !named.has(issue));
        if (unnamed.length > 0) {
            this._logger.warn(`Leaving ${unnamed.map(issue => `#${issue}`).join(', ')} open: the published release '${tag}' does not name them as resolved.`);
        }

        await this.closeResolvedIssues(tag, decided.filter(issue => named.has(issue)), decision.allowedIssueClosures);
    }

    /**
     * Closes the issues the release notes say this release resolves.
     *
     * Done after the release exists, and never allowed to fail the step. The release is the thing that had to
     * happen; an issue left open because the API refused is a tidiness problem, while a step that fails after
     * publishing makes the run look as though nothing shipped.
     *
     * Read from the published notes, so an issue named only inside a comment the release does not show is not
     * closed by it. The main step must also have authorized the closure.
     */
    private async closeResolvedIssues(tag: string, resolved: number[], allowedIssueClosures: number[] = []): Promise<void> {
        if (!this._closeResolvedIssues) {
            return;
        }

        if (resolved.length === 0) {
            return;
        }

        this._logger.info(`The release notes name ${resolved.length} issue(s) as resolved: ${resolved.map(_ => `#${_}`).join(', ')}.`);

        const allowed = new Set(allowedIssueClosures);
        const skipped = resolved.filter(issue => !allowed.has(issue));
        if (skipped.length > 0) {
            this._logger.warn(`Leaving ${skipped.map(issue => `#${issue}`).join(', ')} open: the main step did not verify a reference authorizing closure.`);
        }

        for (const issue of resolved.filter(issue => allowed.has(issue))) {
            try {
                const closed = await this._issues.close(
                    issue,
                    `Closed by release **${tag}**.`);

                if (closed) {
                    this._logger.info(`Closed #${issue}.`);
                }
            } catch (ex) {
                this._logger.warn(`Could not close #${issue} - leaving it open.`);
                this._logger.warn(ex);
            }
        }
    }
}
