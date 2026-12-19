import { setFailed } from '@actions/core';
import { context } from '@actions/github';
import { Octokit } from '@octokit/rest';

import { DeferredVersionCheck } from './DeferredVersionCheck';
import { HandleVersion } from './HandleVersion';
import { PendingPullRequests } from './PendingPullRequests';
import { PullRequests } from './PullRequests';
import { ReleaseDecisionPayload } from './ReleaseDecisionPayload';
import { ReleaseDecisions } from './ReleaseDecisions';
import { Releases } from './Releases';
import { Versions } from './Versions';
import { inputs } from './inputs';
import { logger } from './logging';
import { setOutputsFrom } from './outputs';
import { writeSummary } from './summary';

const run = async (): Promise<void> => {
    const deferRelease = inputs.deferRelease;
    // GITHUB_API_URL is always set by the runner (to https://api.github.com on github.com, or the enterprise
    // host on GitHub Enterprise Server), so honoring it keeps the action working on both.
    const octokit = new Octokit({ auth: inputs.gitHubToken || undefined, baseUrl: process.env.GITHUB_API_URL || undefined });
    const releases = new Releases(octokit, context, logger, inputs.tagPrefix);

    const handleVersion = new HandleVersion(
        new PullRequests(octokit, context, logger),
        new Versions(releases, logger, inputs),
        // A deferred decision is recorded only once it has been checked: the variable is job-wide, so a later
        // step in the same job must never pick up a decision the check rejected.
        deferRelease ? { record: () => undefined, read: () => undefined } : new ReleaseDecisions(),
        inputs,
        context,
        logger,
        (inputs.releaseWindow ?? 0) > 0 ? new PendingPullRequests(octokit, releases, context, logger) : undefined);

    const decided = await handleVersion.run();
    const decision = deferRelease ? await new DeferredVersionCheck(releases, new ReleaseDecisions(), logger).check(decided) : decided;
    const releaseDecision = deferRelease
        ? ReleaseDecisionPayload.encode(decision, { repository: `${context.repo.owner}/${context.repo.repo}`, tagPrefix: inputs.tagPrefix })
        : undefined;
    setOutputsFrom(decision, releaseDecision);
    if (decision.failureMessage) setFailed(decision.failureMessage);
    await writeSummary(decision, logger);
};

run().catch(ex => setFailed(ex instanceof Error ? ex : String(ex)));
