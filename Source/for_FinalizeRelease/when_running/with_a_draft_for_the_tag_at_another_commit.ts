import { beforeEach, describe, it } from 'vitest';

import { VersionClaimedByAnotherCommit } from '../../VersionClaimedByAnotherCommit';
import { decide } from '../given/a_finalize_run';
import { aDraftRelease, aFinalizeRunWithGitHub } from '../given/a_finalize_run_with_github';

describe.each([true, false])('when finalizing with draft: %s and a draft at another commit', draft => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let thrown: unknown;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(draft);
        run.github.setReleases([aDraftRelease({ target_commitish: 'c'.repeat(40) })]);
        thrown = await run.run(decide()).catch(ex => ex);
    });

    it('should fail because the version was claimed by another commit', () => {
        (thrown as VersionClaimedByAnotherCommit).should.be.instanceOf(VersionClaimedByAnotherCommit);
    });

    it('should not create another release', () => {
        run.github.createRelease.called.should.be.false;
    });

    it('should not publish the existing draft', () => {
        run.github.updateRelease.called.should.be.false;
    });

    it('should not close any issues', () => {
        run.issues.close.called.should.be.false;
    });
});
