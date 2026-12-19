import { beforeEach, describe, it } from 'vitest';

import { FinalizeRelease } from '../../FinalizeRelease';
import { aFinalizeRun, decide } from '../given/a_finalize_run';

describe('when finalizing with another release for the commit', () => {
    let run: ReturnType<typeof aFinalizeRun>;
    let result: Awaited<ReturnType<FinalizeRelease['run']>>;

    beforeEach(async () => {
        run = aFinalizeRun();
        run.releases.existsForSha.resolves(true);
        result = await run.finalize.run(decide());
    });

    it('should report that the commit was already released', () => {
        result.outcome.should.equal('commit-already-released');
    });

    it('should not create another release', () => {
        run.releases.create.called.should.be.false;
    });
});
