// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, describe, it } from 'vitest';

import { ReleaseDecision } from '../../ReleaseDecision';
import { aPullRequest, testMergeCommitSha } from '../../specs/aPullRequest';
import { the_main_step } from '../given/the_main_step';

describe('when running the main step for a merged pull request with no resolvable published release', () => {
    let decision: ReleaseDecision;

    beforeEach(async () => {
        const mainStep = new the_main_step(aPullRequest({
            state: 'closed',
            merged: true,
            merged_at: '2026-07-23T10:00:00Z',
            labels: [{ name: 'minor' }]
        }));
        mainStep.releases.existsForSha.withArgs(testMergeCommitSha).resolves(true);

        decision = await mainStep.run();
    });

    it('should still report that the commit was already released without publishing or creating a release', () => {
        decision.should.include({ reason: 'already-released', shouldPublish: false, shouldCreateRelease: false });
    });

    it('should not carry a released version or tag', () => {
        decision.should.not.have.any.keys('releasedVersion', 'releasedTag');
    });
});
