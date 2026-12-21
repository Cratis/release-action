import { setOutput } from '@actions/core';

import { ReleaseDecision } from './ReleaseDecision';
import { ReleaseOutcome } from './ReleaseOutcome';

/**
 * Sets the outputs of the action from the decision the main step arrived at.
 */
export const setOutputsFrom = (decision: ReleaseDecision, releaseDecision?: string): void => {
    setOutput('version', decision.version);
    setOutput('tag', decision.tag);
    setOutput('should-publish', decision.shouldPublish);
    setOutput('prerelease', decision.isPrerelease);
    setOutput('isolated-for-pull-request', decision.isIsolatedForPullRequest);
    setOutput('previous-version', decision.previousVersion);
    setOutput('reason', decision.reason);
    if (decision.pullRequests) setOutput('pull-requests', decision.pullRequests.join(','));
    setOutput('released-version', decision.releasedVersion ?? '');
    setOutput('released-tag', decision.releasedTag ?? '');
    if (releaseDecision !== undefined) setOutput('release-decision', releaseDecision);
};

/** Sets the outputs of the finalize action. */
export const setFinalizeOutputsFrom = (result: { version: string; tag: string; outcome: ReleaseOutcome; releaseId?: number }): void => {
    setOutput('version', result.version);
    setOutput('tag', result.tag);
    setOutput('outcome', result.outcome);
    if (result.releaseId !== undefined) setOutput('release-id', result.releaseId);
};
