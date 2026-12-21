import { beforeEach, describe, it } from 'vitest';

import { FinalizeRelease } from '../../FinalizeRelease';
import { decide } from '../given/a_finalize_run';
import { aDraftRelease, aFinalizeRunWithGitHub } from '../given/a_finalize_run_with_github';

describe('when finalizing a draft again at the same tag and commit', () => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let result: Awaited<ReturnType<FinalizeRelease['run']>>;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(true);
        run.github.setReleasePages([[aDraftRelease({ tag_name: 'v1.2.3' })], [aDraftRelease()]]);
        result = await run.run(decide());
    });

    it('should report that the matching draft exists', () => {
        result.outcome.should.equal('draft-exists');
    });

    it('should report the id of the reused draft', () => {
        (result.releaseId as number).should.equal(255);
    });

    it('should not create a duplicate', () => {
        run.github.createRelease.called.should.be.false;
    });

    it('should leave the draft unpublished', () => {
        run.github.updateRelease.called.should.be.false;
    });

    it('should not close any issues', () => {
        run.issues.close.called.should.be.false;
    });
});
