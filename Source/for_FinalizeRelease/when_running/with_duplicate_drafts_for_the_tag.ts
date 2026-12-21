import { beforeEach, describe, it } from 'vitest';

import { decide } from '../given/a_finalize_run';
import { aDraftRelease, aFinalizeRunWithGitHub } from '../given/a_finalize_run_with_github';

describe('when finalizing a draft and more than one draft exists for the tag', () => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let thrown: Error;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(true);
        run.github.setReleases([aDraftRelease({ id: 255 }), aDraftRelease({ id: 301 })]);
        thrown = await run.run(decide()).catch(ex => ex);
    });

    it('should fail naming every draft id', () => {
        thrown.message.should.include('255').and.include('301');
    });

    it('should not create another draft', () => {
        run.github.createRelease.called.should.be.false;
    });

    it('should not publish any of them', () => {
        run.github.updateRelease.called.should.be.false;
    });
});
