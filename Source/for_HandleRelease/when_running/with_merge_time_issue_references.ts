// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import sinon from 'sinon';
import { describe, it } from 'vitest';

import { HandleRelease } from '../../HandleRelease';
import { HandleVersion } from '../../HandleVersion';
import { ReleaseDecision } from '../../ReleaseDecision';
import { PullRequests } from '../../PullRequests';
import { Versions } from '../../Versions';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { aPullRequest } from '../../specs/aPullRequest';
import { anActionContext } from '../../specs/anActionContext';
import { aFakeOctokit } from '../../specs/aFakeOctokit';
import { someIssues } from '../../specs/someIssues';
import { someReleases } from '../../specs/someReleases';
import { noInputs } from '../../for_HandleVersion/given/the_main_step';
import { aDecisionToRelease, aRecordedDecision } from '../given/a_recorded_decision';

const mergedAt = '2026-07-23T10:00:00Z';
const editedBeforeMerge = '2026-07-23T09:00:00Z';
const editedAfterMerge = '2026-07-23T11:00:00Z';

const mergedPullRequest = (number: number, body: string) => aPullRequest({
    number, body, state: 'closed', merged: true, merged_at: mergedAt, labels: [{ name: 'patch' }]
});

const description = (body: string, lastEditedAt: string | null) => ({
    repository: { pullRequest: { body, mergedAt, lastEditedAt } }
});

const publishing = (pullRequests = [mergedPullRequest(42, '## Fixed\n\n- Fixed the thing (#123)')]) => {
    const github = aFakeOctokit();
    const context = anActionContext(pullRequests[0]);
    const releases = someReleases();
    const issues = someIssues();
    const logger = new RecordingLogger();
    let recorded: ReleaseDecision | undefined;
    const decisions = { record: (decision: ReleaseDecision) => { recorded = decision; }, read: () => recorded };

    return {
        github,
        releases,
        issues,
        logger,
        async run(inputs = noInputs) {
            const batched = pullRequests.length > 1;
            const pending = { get: sinon.stub().resolves({ pullRequests, fallback: false }) };
            const runContext = batched || inputs.version ? { ...context, eventName: 'workflow_dispatch', payload: {} } : context;
            await new HandleVersion(
                new PullRequests(github.octokit, runContext, logger), new Versions(releases, logger), decisions,
                batched ? { ...inputs, releaseWindow: 60, version: '0.0.0' } : inputs, runContext, logger, pending).run();
            await new HandleRelease(releases, decisions, issues, runContext, logger).run();
        }
    };
};

describe('when releasing with merge-time issue references', () => {
    it.each([null, editedBeforeMerge])('should close a named issue when the description is unchanged since merge (%s)', async lastEditedAt => {
        const release = publishing();
        release.github.graphql.resolves(description('## Fixed\n\n- Fixed the thing (#123)', lastEditedAt));

        await release.run();

        release.releases.create.calledOnce.should.be.true;
        release.issues.close.args.map(([issue]) => issue).should.deep.equal([123]);
    });

    it.each([
        { scenario: 'edited after merge', lookup: description('- Fixed the thing (#123)', editedAfterMerge) },
        { scenario: 'edited in the same second as the merge', lookup: description('- Fixed the thing (#123)', mergedAt) },
        { scenario: 'missing from GitHub', lookup: { repository: { pullRequest: null } } },
        { scenario: 'not marked as merged', lookup: { repository: { pullRequest: { body: '- Fixed the thing (#123)', mergedAt: null, lastEditedAt: null } } } },
        { scenario: 'reported with an invalid edit timestamp', lookup: description('- Fixed the thing (#123)', 'unknown') }
    ])('should publish without closing issues when the description was $scenario', async ({ lookup }) => {
        const release = publishing();
        release.github.graphql.resolves(lookup);

        await release.run();

        release.releases.create.firstCall.args[0].notes.should.equal('## Fixed\n\n- Fixed the thing (#123)');
        release.issues.close.called.should.be.false;
        release.logger.messages.some(message => message.includes('#42') && message.includes('#123')).should.be.true;
    });

    it('should publish without closing issues when the lookup fails', async () => {
        const release = publishing();
        release.github.graphql.rejects(new Error('Description lookup unavailable'));

        await release.run();

        release.releases.create.firstCall.args[0].notes.should.equal('## Fixed\n\n- Fixed the thing (#123)');
        release.issues.close.called.should.be.false;
        release.logger.messages.some(message => message.includes('#42') && message.includes('#123')).should.be.true;
    });

    it('should close only references common to the published notes and the verified description', async () => {
        const release = publishing([mergedPullRequest(42, '- First fix (#123)\n- Unverified fix (#456)')]);
        release.github.graphql.resolves(description('- First fix (#123)\n- Unpublished fix (#789)', null));

        await release.run();

        release.releases.create.firstCall.args[0].notes.should.equal('- First fix (#123)\n- Unverified fix (#456)');
        release.issues.close.args.map(([issue]) => issue).should.deep.equal([123]);
    });

    it('should check each pull request separately in a batch', async () => {
        const release = publishing([
            mergedPullRequest(42, '## Fixed\n\n- First fix (#123)'),
            mergedPullRequest(43, '## Fixed\n\n- Second fix (#456)')
        ]);
        release.github.graphql.withArgs(sinon.match.string, sinon.match({ number: 42 }))
            .resolves(description('## Fixed\n\n- First fix (#123)', null));
        release.github.graphql.withArgs(sinon.match.string, sinon.match({ number: 43 }))
            .resolves(description('## Fixed\n\n- Second fix (#456)', editedAfterMerge));

        await release.run();

        release.releases.create.firstCall.args[0].notes.should.equal('## Fixed\n\n- First fix (#123)\n\n- Second fix (#456)');
        release.issues.close.args.map(([issue]) => issue).should.deep.equal([123]);
    });

    it('should close issues from manually supplied release notes without a pull request lookup', async () => {
        const release = publishing();

        await release.run({ ...noInputs, version: '2.0.0', releaseNotes: '## Fixed\n\n- Manual fix (#123)' });

        release.releases.create.calledOnce.should.be.true;
        release.issues.close.args.map(([issue]) => issue).should.deep.equal([123]);
        release.github.graphql.called.should.be.false;
    });

    it('should publish without closing issues when a recorded decision has no authorization field', async () => {
        const releases = someReleases();
        const issues = someIssues();
        const decisions = aRecordedDecision(aDecisionToRelease({ releaseNotes: '- Fixed the thing (#123)' }));

        await new HandleRelease(releases, decisions, issues, anActionContext(), new RecordingLogger()).run();

        releases.create.calledOnce.should.be.true;
        issues.close.called.should.be.false;
    });
});
