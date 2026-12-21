import { beforeEach, describe, it } from 'vitest';

import { decide, decidedSha } from '../given/a_finalize_run';
import { aDraftRelease, aFinalizeRunWithGitHub } from '../given/a_finalize_run_with_github';

describe('when publishing by release-id and another public release has its tag at the decided commit but a different stored target', () => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let thrown: Error;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(undefined, 255);
        run.github.setReleases([
            aDraftRelease(),
            aDraftRelease({ id: 256, tag_name: 'v1.2.3', draft: false, target_commitish: 'c'.repeat(40) })
        ]);
        run.tagAt({ type: 'commit', sha: decidedSha });
        thrown = await run.run(decide()).catch(ex => ex);
    });

    it('should fail because the supplied draft was not published', () => {
        thrown.message.should.include('255');
    });

    it('should not publish or close any issues', () => {
        run.github.updateRelease.called.should.be.false;
        run.issues.close.called.should.be.false;
    });
});

describe.each([
    ['a branch', 'main'],
    ['another commit', 'c'.repeat(40)]
])('when re-running a publish whose public release is stored as targeting %s but whose tag is at the decided commit', (_, target) => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let result: Awaited<ReturnType<ReturnType<typeof aFinalizeRunWithGitHub>['run']>>;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(undefined, 255);
        const published = aDraftRelease({ draft: false, target_commitish: target });
        run.github.setReleases([published]);
        run.github.getReleaseByTag.resolves({ data: published });
        run.tagAt({ type: 'commit', sha: decidedSha });
        result = await run.run(decide());
    });

    it('should report the supplied release as already released', () => {
        result.should.deep.include({ outcome: 'already-released', releaseId: 255 });
    });

    it('should not publish again', () => {
        run.github.updateRelease.called.should.be.false;
    });
});
