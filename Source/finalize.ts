import { getInput, setFailed } from '@actions/core';
import { context } from '@actions/github';
import { Octokit } from '@octokit/rest';

import { FinalizeRelease } from './FinalizeRelease';
import { Issues } from './Issues';
import { readFinalizeOptions } from './finalizeOptions';
import { Releases } from './Releases';
import { inputs } from './inputs';
import { logger } from './logging';
import { setFinalizeOutputsFrom } from './outputs';

const run = async (): Promise<void> => {
    // GITHUB_API_URL is always set by the runner (to https://api.github.com on github.com, or the enterprise
    // host on GitHub Enterprise Server), so honoring it keeps the action working on both.
    const octokit = new Octokit({ auth: inputs.gitHubToken || undefined, baseUrl: process.env.GITHUB_API_URL || undefined });

    const { draft, releaseId } = readFinalizeOptions();
    const result = await new FinalizeRelease(
        tagPrefix => new Releases(octokit, context, logger, tagPrefix),
        new Issues(octokit, context, logger),
        context,
        logger,
        inputs.closeResolvedIssues).run(getInput('release-decision'), draft, releaseId);
    setFinalizeOutputsFrom(result);
};

run().catch(ex => setFailed(ex instanceof Error ? ex : String(ex)));
