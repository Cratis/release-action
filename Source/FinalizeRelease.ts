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
        readonly _releases: IReleases,
        readonly _issues: IIssues,
        readonly _context: IActionContext,
        readonly _logger: ILogger,
        readonly _closeResolvedIssues: boolean) {
    }

    async run(rawPayload: string): Promise<{ version: string; tag: string; outcome: ReleaseOutcome }> {
        const { owner, repo } = this._context.repo;
        const decision = ReleaseDecisionPayload.decode(rawPayload, `${owner}/${repo}`);
        const pullRequests = decision.pullRequests?.map(number => `#${number}`).join(', ');
        this._logger.info(`Finalizing ${decision.tag} at ${decision.targetCommitish}${pullRequests ? ` for pull requests ${pullRequests}` : ''}`);

        const outcome = await new HandleRelease(
            this._releases,
            { record: () => { throw new Error('read-only'); }, read: () => decision },
            this._issues,
            this._context,
            this._logger,
            this._closeResolvedIssues).run();

        return { version: decision.version, tag: decision.tag, outcome };
    }
}
