// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, describe, it } from 'vitest';

import { PullRequest } from '../../PullRequest';
import { a_batched_main_step } from '../given/a_batched_main_step';

const edited = { unavailableReason: 'the last edit was at or after the merge' };

describe('when running the main step for a pull request read from GitHub', () => {
    let context: a_batched_main_step;
    let pullRequest: PullRequest;

    beforeEach(() => {
        context = new a_batched_main_step();
        context.inputs = { ...context.inputs, releaseWindow: 0 };
        context.context = { ...context.context, eventName: 'push' };
        pullRequest = context.merged(1);
        context.pullRequests.getMergedPullRequest = async () => pullRequest;
    });

    it('should publish the verified description', async () => {
        context.pullRequests.getDescriptionAtMerge = async () => ({ body: 'As it was at merge' });
        const result = await context.handler().run();
        result.shouldPublish.should.be.true;
        result.releaseNotes.should.equal('As it was at merge');
    });

    it('should read the description once for the notes and the issues to close', async () => {
        let reads = 0;
        context.pullRequests.getDescriptionAtMerge = async () => { reads++; return { body: '- Fixed it (#123)' }; };
        const result = await context.handler().run();
        (result.allowedIssueClosures ?? []).should.deep.equal([123]);
        reads.should.equal(1);
    });

    it('should fail without publishing when the description cannot be verified', async () => {
        context.pullRequests.getDescriptionAtMerge = async () => edited;
        const result = await context.handler().run();
        result.shouldPublish.should.be.false;
        result.shouldCreateRelease.should.be.false;
        result.reason.should.equal('error');
        result.releaseNotes.should.equal('');
        (result.explanation ?? '').should.equal(result.failureMessage);
        (result.failureMessage ?? '').should.contain('#1').and.contain(edited.unavailableReason).and.contain('release-notes');
    });

    it('should not need the description when nothing is released', async () => {
        pullRequest = context.merged(1, ['no-release']);
        context.pullRequests.getDescriptionAtMerge = async () => edited;
        const result = await context.handler().run();
        result.reason.should.equal('no-release');
        (result.failureMessage === undefined).should.be.true;
    });

    it('should verify a merged pull request from an event other than its closing', async () => {
        context.context = { ...context.context, eventName: 'pull_request',
            payload: { action: 'edited', pull_request: pullRequest as unknown as Record<string, unknown> } };
        context.pullRequests.getDescriptionAtMerge = async () => edited;
        const result = await context.handler().run();
        result.reason.should.equal('error');
    });

    it('should publish the description the closing event carried', async () => {
        context.context = { ...context.context, eventName: 'pull_request',
            payload: { action: 'closed', pull_request: pullRequest as unknown as Record<string, unknown> } };
        context.pullRequests.getDescriptionAtMerge = async () => edited;
        const result = await context.handler().run();
        result.shouldPublish.should.be.true;
        result.releaseNotes.should.equal(pullRequest.body ?? '');
    });
});

describe('when running the main step for a batch', () => {
    let context: a_batched_main_step;
    let pullRequests: PullRequest[];

    beforeEach(() => {
        context = new a_batched_main_step();
        pullRequests = [context.merged(1, ['patch'], 90), context.merged(2)];
        context.pending.get.resolves({ pullRequests, fallback: false });
    });

    it('should publish the verified descriptions', async () => {
        context.pullRequests.getDescriptionAtMerge = async number => ({ body: `## Fixed\n\n- Verified ${number}. (#${number})` });
        const result = await context.handler().run();
        result.releaseNotes.should.equal('## Fixed\n\n- Verified 1. (#1)\n\n- Verified 2. (#2)');
    });

    it('should fail without publishing and name every pull request that cannot be verified', async () => {
        context.pullRequests.getDescriptionAtMerge = async () => edited;
        const result = await context.handler().run();
        result.shouldPublish.should.be.false;
        result.reason.should.equal('error');
        (result.pullRequests ?? []).should.deep.equal([1, 2]);
        (result.failureMessage ?? '').should.contain('#1').and.contain('#2').and.contain('release-notes');
    });

    it('should not read descriptions while the batch is waiting for the window', async () => {
        context.pending.get.resolves({ pullRequests: [context.merged(1)], fallback: false });
        context.pullRequests.getDescriptionAtMerge = async () => edited;
        const result = await context.handler().run();
        result.reason.should.equal('batched');
    });
});
