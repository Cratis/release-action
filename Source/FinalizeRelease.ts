import { HandleRelease } from './HandleRelease';
import { IActionContext } from './IActionContext';
import { IIssues } from './IIssues';
import { ILogger } from './ILogger';
import { IReleases } from './IReleases';
import { ReleaseDecisionPayload } from './ReleaseDecisionPayload';
import { ReleaseOutcome } from './ReleaseOutcome';

/** Carries out the release decision handed over by an earlier job. */
export class FinalizeRelease {

    constructor(
        readonly _releasesFor: (tagPrefix: string) => IReleases,
        readonly _issues: IIssues,
        readonly _context: IActionContext,
        readonly _logger: ILogger,
        readonly _closeResolvedIssues: boolean) {
    }

    async run(rawPayload: string, draft: boolean = false): Promise<{ version: string; tag: string; outcome: ReleaseOutcome }> {
        const { owner, repo } = this._context.repo;
        const decision = ReleaseDecisionPayload.decode(rawPayload, `${owner}/${repo}`);
        const pullRequests = decision.pullRequests?.map(number => `#${number}`).join(', ');
        this._logger.info(`Finalizing ${decision.tag} at ${decision.targetCommitish}${pullRequests ? ` for pull requests ${pullRequests}` : ''}`);

        // The payload is validated to hold tag = tagPrefix + version, so the prefix the decide job used is the
        // part of the tag before the version. Finalize has no tag-prefix input of its own.
        const tagPrefix = decision.tag.slice(0, decision.tag.length - decision.version.length);

        const outcome = await new HandleRelease(
            this._releasesFor(tagPrefix),
            { record: () => { throw new Error('read-only'); }, read: () => decision },
            this._issues,
            this._context,
            this._logger,
            this._closeResolvedIssues).run({ draft });

        return { version: decision.version, tag: decision.tag, outcome };
    }
}
