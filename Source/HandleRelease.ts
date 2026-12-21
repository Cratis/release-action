import { IActionContext } from './IActionContext';
import { IIssues } from './IIssues';
import { ILogger } from './ILogger';
import { IReleaseDecisions } from './IReleaseDecisions';
import { IReleases } from './IReleases';
import { ReleaseDecision } from './ReleaseDecision';
import { ReleaseNotes } from './ReleaseNotes';
import { ReleaseOutcome } from './ReleaseOutcome';
import { ResolvedIssues } from './ResolvedIssues';
import { VersionClaimedByAnotherCommit } from './VersionClaimedByAnotherCommit';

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

    async run({ draft }: { draft?: boolean } = {}): Promise<ReleaseOutcome> {
        if (this._deferred) {
            this._logger.info('Release creation is deferred - the finalize action (Cratis/release-action/finalize) creates the release from the release-decision output.');
            return 'deferred';
        }

        const decision = this._decisions.read();
        if (!decision) {
            this._logger.info('The main step did not record a release decision - no release will be created.');
            return 'not-requested';
        }

        if (!decision.shouldCreateRelease) {
            const reason = decision.reason ? ` (reason: ${decision.reason})` : '';
            this._logger.info(`The main step decided that no GitHub release should be created for this run${reason}.`);
            return 'not-requested';
        }

        return this.handleRelease(decision, draft);
    }

    private async handleRelease(decision: ReleaseDecision, draftRequested?: boolean): Promise<ReleaseOutcome> {
        const tag = decision.tag;
        const targetCommitish = decision.targetCommitish || this._context.sha;

        const existingTarget = await this._releases.targetOf(tag);
        if (existingTarget !== undefined) {
            return this.handlePublishedRelease(decision, existingTarget, targetCommitish, draftRequested);
        }

        // Only finalize passes a draft preference. The post step still goes straight to release creation.
        const draft = draftRequested === undefined ? undefined : await this.matchingDraftFor(tag, targetCommitish);
        if (draft && draftRequested) return 'draft-exists';

        // A matching draft must not count as an already published release of this commit.
        if (await this._releases.existsForSha(targetCommitish, draft !== undefined)) {
            this._logger.warn(`A release for commit '${targetCommitish}' already exists - skipping.`);
            return 'commit-already-released';
        }

        if (draft) {
            this._logger.info(`Publishing draft release '${tag}' (ID ${draft.id}).`);
            const publishedNotes = await this._releases.publishDraft(draft, decision.isPrerelease);
            await this.closeIssuesResolvedByExistingRelease(tag, decision, publishedNotes);
            return 'published-draft';
        }

        return this.createRelease(decision, targetCommitish, draftRequested);
    }

    private async handlePublishedRelease(decision: ReleaseDecision, existingTarget: string, targetCommitish: string, draftRequested?: boolean): Promise<ReleaseOutcome> {
        const tag = decision.tag;
        // A parallel run may have used this version. A rerun can only accept a release at the decided commit.
        if (existingTarget !== targetCommitish) {
            throw new VersionClaimedByAnotherCommit(tag, existingTarget, targetCommitish);
        }

        this._logger.warn(`A release for '${tag}' already exists for this commit - skipping.`);
        if (!draftRequested) await this.closeIssuesResolvedByExistingRelease(tag, decision);
        return 'already-released';
    }

    private async matchingDraftFor(tag: string, targetCommitish: string) {
        const draft = await this._releases.draftFor(tag);
        if (!draft) return undefined;

        if (!/^[0-9a-f]{40}$/i.test(draft.targetCommitish)) {
            this._logger.warn(`Ignoring draft release '${tag}' (ID ${draft.id}): target '${draft.targetCommitish}' is not a full commit SHA.`);
            return undefined;
        }

        if (draft.targetCommitish.toLowerCase() !== targetCommitish.toLowerCase()) {
            throw new VersionClaimedByAnotherCommit(tag, draft.targetCommitish, targetCommitish);
        }
        return draft;
    }

    private async createRelease(decision: ReleaseDecision, targetCommitish: string, draft: boolean = false): Promise<ReleaseOutcome> {
        const tag = decision.tag;
        const releaseKind = draft ? 'draft release' : 'release';
        this._logger.info(`Creating ${releaseKind} '${tag}' for commit '${targetCommitish}'.`);

        const notes = ReleaseNotes.withoutComments(decision.releaseNotes);

        await this._releases.create({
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
            return 'draft-created';
        }

        this._logger.info('GitHub release created.');

        await this.closeResolvedIssues(tag, ResolvedIssues.in(notes), decision.allowedIssueClosures);
        return 'created';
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
