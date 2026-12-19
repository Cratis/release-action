import { beforeEach, describe, it } from 'vitest';

import { VersionClaimedByAnotherCommit } from '../../VersionClaimedByAnotherCommit';
import { aFinalizeRun, decide } from '../given/a_finalize_run';

describe('when finalizing with a release for the tag at another commit', () => {
    let run: ReturnType<typeof aFinalizeRun>;
    let thrown: unknown;

    beforeEach(async () => {
        run = aFinalizeRun();
        run.releases.targetOf.resolves('c'.repeat(40));
        thrown = await run.finalize.run(decide()).catch(ex => ex);
    });

    it('should fail because the version was claimed by another commit', () => {
        (thrown as VersionClaimedByAnotherCommit).should.be.instanceOf(VersionClaimedByAnotherCommit);
    });

    it('should not create a release', () => {
        run.releases.create.called.should.be.false;
    });
});
