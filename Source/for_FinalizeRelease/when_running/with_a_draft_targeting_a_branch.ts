import { beforeEach, describe, it } from 'vitest';

import { FinalizeRelease } from '../../FinalizeRelease';
import { decide, decidedSha } from '../given/a_finalize_run';
import { aDraftRelease, aFinalizeRunWithGitHub } from '../given/a_finalize_run_with_github';

// A branch-targeted draft is ignored only on the legacy path (draft omitted); the explicit draft paths treat it as ambiguity.
describe.each([
    [undefined, 'created']
] as const)('when finalizing with draft: %s and a draft targeting a branch', (draft, outcome) => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let result: Awaited<ReturnType<FinalizeRelease['run']>>;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(draft);
        run.github.setReleases([aDraftRelease({ target_commitish: 'main' })]);
        result = await run.run(decide());
    });

    it('should create a release at the decided commit in the requested mode', () => {
        const [release] = run.github.createRelease.firstCall.args;
        release.should.deep.include({ tag_name: 'v1.2.4', target_commitish: decidedSha });
        (release.draft ?? false).should.be.false;
    });

    it('should not change the branch-targeted draft', () => {
        run.github.updateRelease.called.should.be.false;
    });

    it('should report the creation outcome', () => {
        result.outcome.should.equal(outcome);
    });
});
