import { beforeEach, describe, it } from 'vitest';

import { decide, decidedSha } from '../given/a_finalize_run';
import { aDraftRelease, aFinalizeRunWithGitHub } from '../given/a_finalize_run_with_github';

describe.each([
    ['was published', aDraftRelease({ draft: false })],
    ['moved to another tag', aDraftRelease({ tag_name: 'v1.2.5' })],
    ['moved to another commit', aDraftRelease({ target_commitish: 'c'.repeat(40) })],
    ['was deleted', undefined]
])('when the draft %s after it was verified and before it is published', (_, changed) => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let thrown: unknown;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(undefined, 255);
        run.github.setReleases([aDraftRelease()]);
        if (changed) run.github.getRelease.onSecondCall().resolves({ data: changed });
        else run.github.getRelease.onSecondCall().rejects(Object.assign(new Error('Not found'), { status: 404 }));
        thrown = await run.run(decide()).catch(ex => ex);
    });

    it('should fail', () => {
        (thrown instanceof Error).should.be.true;
    });

    it('should not claim the tag or publish', () => {
        run.github.createRef.called.should.be.false;
        run.github.updateRelease.called.should.be.false;
    });

    it('should not close any issues', () => {
        run.issues.close.called.should.be.false;
    });
});

describe.each([
    ['was published', aDraftRelease({ draft: false })],
    ['moved to another tag', aDraftRelease({ tag_name: 'v1.2.5' })],
    ['moved to another commit', aDraftRelease({ target_commitish: 'c'.repeat(40) })],
    ['was deleted', undefined]
])('when the draft %s after its tag was claimed and before it is published', (_, changed) => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let thrown: unknown;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(undefined, 255);
        run.github.setReleases([aDraftRelease()]);
        run.github.createRef.callsFake(() => {
            run.tagAt({ type: 'commit', sha: decidedSha });
            if (changed) run.github.getRelease.resolves({ data: changed });
            else run.github.getRelease.rejects(Object.assign(new Error('Not found'), { status: 404 }));
            return Promise.resolve({ data: {} });
        });
        thrown = await run.run(decide()).catch(ex => ex);
    });

    it('should fail', () => {
        (thrown instanceof Error).should.be.true;
    });

    it('should not publish', () => {
        run.github.updateRelease.called.should.be.false;
    });

    it('should not close any issues', () => {
        run.issues.close.called.should.be.false;
    });
});
