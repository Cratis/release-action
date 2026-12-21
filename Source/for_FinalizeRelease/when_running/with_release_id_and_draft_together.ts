import { beforeEach, describe, it } from 'vitest';

import { decide } from '../given/a_finalize_run';
import { aDraftRelease, aFinalizeRunWithGitHub } from '../given/a_finalize_run_with_github';

describe('when both draft and release-id are given', () => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let thrown: Error;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(true, 255);
        run.github.setReleases([aDraftRelease()]);
        thrown = await run.run(decide()).catch(ex => ex);
    });

    it('should fail as an input error', () => {
        thrown.message.should.include('release-id').and.include('draft');
    });

    it('should change nothing', () => {
        run.github.createRelease.called.should.be.false;
        run.github.updateRelease.called.should.be.false;
    });
});
