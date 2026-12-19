import { beforeEach, describe, it } from 'vitest';

import { ReleaseDecisionPayload } from '../../ReleaseDecisionPayload';
import { aDecisionToRelease } from '../../for_HandleRelease/given/a_recorded_decision';
import { aFinalizeRun, decidedSha } from '../given/a_finalize_run';

// Finalize has no tag-prefix input: the releases it compares against must be read with the prefix the decide job used.
describe('when finalizing a decision with a custom tag prefix', () => {
    let run: ReturnType<typeof aFinalizeRun>;

    beforeEach(async () => {
        run = aFinalizeRun();
        await run.finalize.run(ReleaseDecisionPayload.encode(
            aDecisionToRelease({ tag: 'release-1.2.4', targetCommitish: decidedSha, allowedIssueClosures: [] }),
            { repository: 'cratis/release-action', tagPrefix: 'release-' }));
    });

    it('should read the releases with the prefix from the decision', () => {
        run.tagPrefixes.should.deep.equal(['release-']);
    });

    it('should create the release for the prefixed tag', () => {
        run.releases.create.firstCall.args[0].tag.should.equal('release-1.2.4');
    });
});
