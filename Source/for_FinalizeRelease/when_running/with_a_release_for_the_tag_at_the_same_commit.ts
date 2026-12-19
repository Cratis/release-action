import { beforeEach, describe, it } from 'vitest';

import { FinalizeRelease } from '../../FinalizeRelease';
import { aFinalizeRun, decide, decidedSha } from '../given/a_finalize_run';

describe('when finalizing with a release for the tag at the same commit', () => {
    let run: ReturnType<typeof aFinalizeRun>;
    let result: Awaited<ReturnType<FinalizeRelease['run']>>;

    beforeEach(async () => {
        run = aFinalizeRun();
        run.releases.targetOf.resolves(decidedSha);
        result = await run.finalize.run(decide());
    });

    it('should report that the tag already released the commit', () => {
        result.outcome.should.equal('already-released');
    });

    it('should not create a duplicate release', () => {
        run.releases.create.called.should.be.false;
    });
});
