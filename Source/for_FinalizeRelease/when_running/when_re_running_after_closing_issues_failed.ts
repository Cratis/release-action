import { beforeEach, describe, it } from 'vitest';

import { FinalizeRelease } from '../../FinalizeRelease';
import { aFinalizeRun, decide, decidedSha } from '../given/a_finalize_run';

// The release was created, then closing its issues failed; the re-run finds the release and finishes the job.
describe.each([
    [true, [12]],
    [false, []]
])('when re-running finalize after closing issues failed with closing resolved issues %s', (closeResolvedIssues, closed) => {
    let run: ReturnType<typeof aFinalizeRun>;
    let result: Awaited<ReturnType<FinalizeRelease['run']>>;

    beforeEach(async () => {
        run = aFinalizeRun(closeResolvedIssues);
        run.releases.targetOf.resolves(decidedSha);
        result = await run.finalize.run(decide());
    });

    it('should report that the tag already released the commit', () => {
        result.outcome.should.equal('already-released');
    });

    it('should not create a duplicate release', () => {
        run.releases.create.called.should.be.false;
    });

    it('should close the authorized resolved issues only when closing is turned on', () => {
        run.issues.close.getCalls().map(call => call.args[0]).should.deep.equal(closed);
    });
});
