import { beforeEach, describe, it } from 'vitest';

import { decide, decidedSha } from '../given/a_finalize_run';
import { aDraftRelease, aFinalizeRunWithGitHub } from '../given/a_finalize_run_with_github';

describe.each([
    ['nothing exists for the tag', []],
    ['a draft for the tag exists', [aDraftRelease()]],
    ['another release exists for the commit', [aDraftRelease({ id: 256, tag_name: 'v1.2.3', draft: false, target_commitish: decidedSha })]]
])('when draft is explicitly false without release-id and %s', (_, releases) => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let thrown: Error;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(false, undefined);
        run.github.setReleases(releases);
        thrown = await run.run(decide()).catch(ex => ex);
    });

    it('should fail pointing at the release-id input', () => {
        thrown.message.should.include('release-id');
    });

    it('should not write anything', () => {
        run.github.createRelease.called.should.be.false;
        run.github.updateRelease.called.should.be.false;
        run.github.createRef.called.should.be.false;
        run.issues.close.called.should.be.false;
    });
});

describe('when draft is explicitly false with a release-id', () => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let outcome: string;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(false, 255);
        const draft = aDraftRelease();
        run.github.setReleases([draft]);
        run.github.updateRelease.resolves({ data: { ...draft, draft: false } });
        run.github.getTag.resolves({ data: { object: { type: 'commit', sha: decidedSha } } });
        outcome = (await run.run(decide())).outcome;
    });

    it('should publish the draft', () => {
        outcome.should.equal('published-draft');
    });
});
