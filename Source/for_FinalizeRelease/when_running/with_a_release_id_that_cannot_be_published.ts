import { beforeEach, describe, it } from 'vitest';

import { decide } from '../given/a_finalize_run';
import { aDraftRelease, aFinalizeRunWithGitHub } from '../given/a_finalize_run_with_github';

describe.each([
    ['the draft was deleted', []],
    ['the draft is for another tag', [aDraftRelease({ tag_name: 'v1.2.5' })]],
    ['the draft targets another commit', [aDraftRelease({ target_commitish: 'c'.repeat(40) })]],
    ['the draft targets a branch', [aDraftRelease({ target_commitish: 'main' })]],
    ['a published release with that id is for another tag', [aDraftRelease({ tag_name: 'v1.2.5', draft: false })]],
    ['a published release with that id is at another commit', [aDraftRelease({ target_commitish: 'c'.repeat(40), draft: false })]]
])('when release-id is given and %s', (_, releases) => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let thrown: unknown;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(undefined, 255);
        run.github.setReleases(releases);
        thrown = await run.run(decide()).catch(ex => ex);
    });

    it('should fail', () => {
        (thrown instanceof Error).should.be.true;
    });

    it('should not fall back to creating a public release', () => {
        run.github.createRelease.called.should.be.false;
    });

    it('should not publish or claim anything', () => {
        run.github.updateRelease.called.should.be.false;
        run.github.createRef.called.should.be.false;
    });

    it('should not close any issues', () => {
        run.issues.close.called.should.be.false;
    });
});
