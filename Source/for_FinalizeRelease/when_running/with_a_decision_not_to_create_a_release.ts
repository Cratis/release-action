import { beforeEach, describe, it } from 'vitest';

import { FinalizeRelease } from '../../FinalizeRelease';
import { ReleaseReason } from '../../ReleaseReason';
import { aDecisionToRelease } from '../../for_HandleRelease/given/a_recorded_decision';
import { aFinalizeRun, decide } from '../given/a_finalize_run';

const reasons: ReleaseReason[] = ['prerelease', 'already-released', 'batched', 'nothing-pending'];

describe.each(reasons)('when finalizing a decision not to create a release (%s)', reason => {
    let run: ReturnType<typeof aFinalizeRun>;
    let result: Awaited<ReturnType<FinalizeRelease['run']>>;

    beforeEach(async () => {
        run = aFinalizeRun();
        result = await run.finalize.run(decide(aDecisionToRelease({ shouldCreateRelease: false, reason })));
    });

    it('should report that no release was requested without a version or tag', () => {
        result.should.deep.equal({ version: '', tag: '', outcome: 'not-requested' });
    });

    it('should not look up the tag', () => {
        run.releases.targetOf.called.should.be.false;
    });

    it('should not look up releases for the commit', () => {
        run.releases.existsForSha.called.should.be.false;
    });

    it('should not create a release', () => {
        run.releases.create.called.should.be.false;
    });
});
