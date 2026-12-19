import { beforeEach, describe, it } from 'vitest';

import { aFinalizeRun, decide } from '../given/a_finalize_run';

describe('when finalizing with closing resolved issues turned off', () => {
    let run: ReturnType<typeof aFinalizeRun>;

    beforeEach(async () => {
        run = aFinalizeRun(false);
        await run.finalize.run(decide());
    });

    it('should create the release', () => {
        run.releases.create.calledOnce.should.be.true;
    });

    it('should not close issues', () => {
        run.issues.close.called.should.be.false;
    });
});
