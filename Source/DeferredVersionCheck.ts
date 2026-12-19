import { ILogger } from './ILogger';
import { IReleaseDecisions } from './IReleaseDecisions';
import { IReleases } from './IReleases';
import { ReleaseDecision, nothingToRelease } from './ReleaseDecision';

/**
 * Checks, before a deferred decision lets anything be published, that the decided version is not already taken by
 * another commit.
 *
 * With a deferred release, artifacts are published long before finalize creates the release, so finalize is too
 * late to notice that the tag belongs to another commit: by then an image may already carry the version. A tag or
 * release for the decided tag at the decided commit is a re-run and passes. Two runs that both decide before
 * either finalizes are not caught here - only a workflow-wide concurrency group prevents that.
 *
 * Only the checked decision is recorded for later steps of the job, so none of them can act on one it rejected.
 */
export class DeferredVersionCheck {

    constructor(
        readonly _releases: IReleases,
        readonly _decisions: IReleaseDecisions,
        readonly _logger: ILogger) {
    }

    async check(decision: ReleaseDecision): Promise<ReleaseDecision> {
        const checked = await this.checked(decision);
        this._decisions.record(checked);
        return checked;
    }

    private async checked(decision: ReleaseDecision): Promise<ReleaseDecision> {
        if (!decision.shouldPublish || !decision.tag) return decision;

        let claims: (string | undefined)[];
        try {
            // Looked up independently: a release recording one commit must not hide a tag moved to another.
            claims = [await this._releases.targetOf(decision.tag), await this._releases.tagTargetOf(decision.tag)];
        } catch (ex) {
            this._logger.error(ex);
            return this.failed(`Could not check whether '${decision.tag}' is already taken by another commit - nothing will be published.`);
        }

        const claimedBy = claims.find(claim => claim !== undefined && claim.toLowerCase() !== decision.targetCommitish.toLowerCase());
        if (claimedBy === undefined) return decision;

        return this.failed(
            `The version '${decision.tag}' is already taken by commit '${claimedBy}', not '${decision.targetCommitish}' - nothing will be published. ` +
            'Another run may have claimed it, or a tag without a release was left behind. Re-run the workflow to work out the next version, ' +
            'or remove the stray tag if no release uses it.');
    }

    private failed(failureMessage: string): ReleaseDecision {
        this._logger.error(failureMessage);
        return { ...nothingToRelease('error'), failureMessage };
    }
}
