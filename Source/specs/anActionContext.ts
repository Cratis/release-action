import { IActionContext } from '../IActionContext';
import { PullRequest } from '../PullRequest';
import { testMergeCommitSha } from './aPullRequest';

/**
 * Builds an action context for a spec. Defaults to a `pull_request` event without a pull request in the
 * payload - specs that need one pass it in. A closed pull request arrives with the `closed` action, as GitHub sends it.
 */
export const anActionContext = (pullRequest?: PullRequest, sha: string = testMergeCommitSha): IActionContext => ({
    eventName: 'pull_request',
    sha,
    repo: { owner: 'cratis', repo: 'release-action' },
    payload: { action: pullRequest?.state === 'closed' ? 'closed' : 'synchronize', pull_request: pullRequest as unknown as Record<string, unknown> }
});
