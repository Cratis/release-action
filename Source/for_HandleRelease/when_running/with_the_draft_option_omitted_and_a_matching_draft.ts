import { beforeEach, describe, it } from 'vitest';

import { HandleRelease } from '../../HandleRelease';
import { ReleaseOutcome } from '../../ReleaseOutcome';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { anActionContext } from '../../specs/anActionContext';
import { someIssues } from '../../specs/someIssues';
import { StubbedReleases, someReleases } from '../../specs/someReleases';
import { aDecisionToRelease, aRecordedDecision } from '../given/a_recorded_decision';

const sha = 'a'.repeat(40);

// v1.7.x: no draft lookup and no publishing of drafts - the release is created.
describe('when running without a draft option while a matching draft exists', () => {
    let releases: StubbedReleases;
    let outcome: ReleaseOutcome;

    beforeEach(async () => {
        releases = someReleases();
        releases.draftsFor.resolves([{ id: 255, tag: 'v1.2.4', targetCommitish: sha }]);
        releases.releaseById.resolves({ id: 255, tag: 'v1.2.4', targetCommitish: sha, draft: true });
        outcome = await new HandleRelease(
            releases,
            aRecordedDecision(aDecisionToRelease()),
            someIssues(),
            anActionContext(),
            new RecordingLogger()).run();
    });

    it('should create the release', () => {
        releases.create.calledOnce.should.be.true;
    });

    it('should never look for drafts or publish one', () => {
        releases.draftsFor.called.should.be.false;
        releases.publishDraft.called.should.be.false;
    });

    it('should report the release as created', () => {
        outcome.should.equal('created');
    });
});
