import { beforeEach, describe, it } from 'vitest';

import { decide, decidedSha } from '../given/a_finalize_run';
import { aDraftRelease, aFinalizeRunWithGitHub } from '../given/a_finalize_run_with_github';

describe.each([
    ['does not list the id', [aDraftRelease({ id: 300 })]],
    ['lists no draft for the tag', []],
    ['lists the id as published', [aDraftRelease({ draft: false })]],
    ['lists the id at another commit', [aDraftRelease({ target_commitish: 'c'.repeat(40) })]],
    ['lists the id for another tag', [aDraftRelease({ tag_name: 'v1.2.5' })]]
])('when publishing by release-id and the draft listing for the tag %s', (_, listed) => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let thrown: unknown;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(undefined, 255);
        run.github.setReleases(listed);
        run.github.getRelease.resolves({ data: aDraftRelease({ target_commitish: decidedSha }) });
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
