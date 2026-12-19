import { beforeEach, describe, it } from 'vitest';

import { HandleRelease } from '../../HandleRelease';
import { ReleaseOutcome } from '../../ReleaseOutcome';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { anActionContext } from '../../specs/anActionContext';
import { StubbedIssues, someIssues } from '../../specs/someIssues';
import { StubbedReleases, someReleases } from '../../specs/someReleases';
import { aDecisionToRelease, aRecordedDecision } from '../given/a_recorded_decision';

describe('when running the post step with release creation deferred', () => {
    let releases: StubbedReleases;
    let issues: StubbedIssues;
    let outcome: ReleaseOutcome;

    beforeEach(async () => {
        releases = someReleases();
        issues = someIssues();
        outcome = await new HandleRelease(
            releases,
            aRecordedDecision(aDecisionToRelease({ releaseNotes: '- Fixed it (#12)', allowedIssueClosures: [12] })),
            issues,
            anActionContext(),
            new RecordingLogger(),
            true,
            true).run();
    });

    it('should report that release creation was deferred', () => {
        outcome.should.equal('deferred');
    });

    it('should not look up the tag', () => {
        releases.targetOf.called.should.be.false;
    });

    it('should not look up releases for the commit', () => {
        releases.existsForSha.called.should.be.false;
    });

    it('should not create a release', () => {
        releases.create.called.should.be.false;
    });

    it('should not close issues', () => {
        issues.close.called.should.be.false;
    });
});
