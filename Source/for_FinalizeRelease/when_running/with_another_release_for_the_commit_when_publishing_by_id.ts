import { beforeEach, describe, it } from 'vitest';

import { decide, decidedSha } from '../given/a_finalize_run';
import { aDraftRelease, aFinalizeRunWithGitHub } from '../given/a_finalize_run_with_github';

describe('when publishing by release-id and another published release exists for the commit', () => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let thrown: Error;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(undefined, 255);
        run.github.setReleases([
            aDraftRelease(),
            aDraftRelease({ id: 256, tag_name: 'v1.2.3', draft: false, target_commitish: decidedSha })
        ]);
        run.tagAt({ type: 'commit', sha: decidedSha });
        thrown = await run.run(decide()).catch(ex => ex);
    });

    it('should fail because the supplied draft was not published', () => {
        thrown.message.should.include('255');
    });

    it('should not claim the tag or publish', () => {
        run.github.createRef.called.should.be.false;
        run.github.updateRelease.called.should.be.false;
    });

    it('should not close any issues', () => {
        run.issues.close.called.should.be.false;
    });
});
