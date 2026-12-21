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

describe('when finalizing a draft and another draft for the tag targets a branch', () => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let thrown: Error;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(true);
        run.github.setReleases([aDraftRelease({ id: 255 }), aDraftRelease({ id: 302, target_commitish: 'main' })]);
        thrown = await run.run(decide()).catch(ex => ex);
    });

    it('should fail naming both drafts', () => {
        thrown.message.should.include('255').and.include('302');
    });

    it('should not create a draft', () => {
        run.github.createRelease.called.should.be.false;
    });
});

describe('when finalizing a draft and the only draft for the tag targets a branch', () => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let thrown: Error;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(true);
        run.github.setReleases([aDraftRelease({ id: 302, target_commitish: 'main' })]);
        thrown = await run.run(decide()).catch(ex => ex);
    });

    it('should not create a second draft beside it', () => {
        run.github.createRelease.called.should.be.false;
        (thrown instanceof Error).should.be.true;
    });
});

describe.each([
    ['a draft at the decided commit', { id: 301 }],
    ['a draft at another commit', { id: 301, target_commitish: 'c'.repeat(40) }],
    ['a draft targeting a branch', { id: 301, target_commitish: 'main' }]
])('when publishing the draft named by release-id and there is also %s for the tag', (_, other) => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let thrown: Error;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(undefined, 255);
        run.github.setReleases([aDraftRelease(), aDraftRelease(other)]);
        thrown = await run.run(decide()).catch(ex => ex);
    });

    it('should fail naming the other draft', () => {
        thrown.message.should.include('301');
    });

    it('should neither claim the tag nor publish nor create', () => {
        run.github.createRef.called.should.be.false;
        run.github.updateRelease.called.should.be.false;
        run.github.createRelease.called.should.be.false;
    });

    it('should not close any issues', () => {
        run.issues.close.called.should.be.false;
    });
});
