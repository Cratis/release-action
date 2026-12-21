import { beforeEach, describe, it } from 'vitest';

import { VersionClaimedByAnotherCommit } from '../../VersionClaimedByAnotherCommit';
import { decide } from '../given/a_finalize_run';
import { aDraftRelease, aFinalizeRunWithGitHub } from '../given/a_finalize_run_with_github';

describe('when publishing a matching draft but its tag now points to another commit', () => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let thrown: unknown;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(false);
        run.github.setReleases([aDraftRelease()]);
        run.github.getRef.resolves({ data: { object: { type: 'commit', sha: 'c'.repeat(40) } } });
        thrown = await run.run(decide()).catch(ex => ex);
    });

    it('should fail because the tag would publish another commit', () => {
        (thrown as VersionClaimedByAnotherCommit).should.be.instanceOf(VersionClaimedByAnotherCommit);
    });

    it('should leave the draft unpublished', () => {
        run.github.updateRelease.called.should.be.false;
    });

    it('should not close any issues', () => {
        run.issues.close.called.should.be.false;
    });
});
