import { beforeEach, describe, it } from 'vitest';

import { VersionClaimedByAnotherCommit } from '../../VersionClaimedByAnotherCommit';
import { decide, decidedSha } from '../given/a_finalize_run';
import { aDraftRelease, aFinalizeRunWithGitHub } from '../given/a_finalize_run_with_github';

describe.each([
    ['a lightweight tag at another commit', { type: 'commit', sha: 'c'.repeat(40) } as const, undefined],
    ['an annotated tag peeling to another commit', { type: 'tag', sha: 'e'.repeat(40) } as const, 'c'.repeat(40)]
])('when publishing a draft and the tag is %s', (_, tag, peeled) => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let thrown: unknown;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(undefined, 255);
        run.github.setReleases([aDraftRelease()]);
        run.tagAt(tag);
        if (peeled) run.github.getTag.resolves({ data: { object: { type: 'commit', sha: peeled } } });
        thrown = await run.run(decide()).catch(ex => ex);
    });

    it('should fail because the tag would publish another commit', () => {
        (thrown instanceof VersionClaimedByAnotherCommit).should.be.true;
    });

    it('should not publish', () => {
        run.github.updateRelease.called.should.be.false;
    });

    it('should not close any issues', () => {
        run.issues.close.called.should.be.false;
    });
});

describe('when a tag is moved to another commit while the draft is being published', () => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let thrown: unknown;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(undefined, 255);
        const draft = aDraftRelease();
        run.github.setReleases([draft]);
        run.github.updateRelease.callsFake(() => {
            run.tagAt({ type: 'commit', sha: 'c'.repeat(40) });
            return Promise.resolve({ data: { ...draft, draft: false } });
        });
        thrown = await run.run(decide()).catch(ex => ex);
    });

    it('should fail saying the published release has the wrong tag', () => {
        (thrown as Error).message.should.include('255').and.include('PUBLIC').and.include('c'.repeat(40));
    });

    it('should not close any issues', () => {
        run.issues.close.called.should.be.false;
    });
});

describe('when re-running a publish whose release now has its tag at another commit', () => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let thrown: unknown;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(undefined, 255);
        const published = aDraftRelease({ draft: false });
        run.github.setReleases([published]);
        run.github.getReleaseByTag.resolves({ data: published });
        run.tagAt({ type: 'commit', sha: 'c'.repeat(40) });
        thrown = await run.run(decide()).catch(ex => ex);
    });

    it('should trust the actual tag rather than the stored target and fail', () => {
        (thrown instanceof VersionClaimedByAnotherCommit).should.be.true;
    });

    it('should not close any issues', () => {
        run.issues.close.called.should.be.false;
    });
});

describe('when re-running a publish whose release is already published at the decided commit', () => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let result: Awaited<ReturnType<ReturnType<typeof aFinalizeRunWithGitHub>['run']>>;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(undefined, 255);
        const published = aDraftRelease({ draft: false });
        run.github.setReleases([published]);
        run.github.getReleaseByTag.resolves({ data: published });
        run.tagAt({ type: 'commit', sha: decidedSha });
        result = await run.run(decide());
    });

    it('should report that the release already exists', () => {
        result.outcome.should.equal('already-released');
    });

    it('should recover the closing of the authorized issue', () => {
        run.issues.close.calledOnceWith(12).should.be.true;
    });

    it('should not publish again', () => {
        run.github.updateRelease.called.should.be.false;
    });
});

describe('when claiming the tag is refused for a reason other than the tag existing', () => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let thrown: unknown;
    const refusal = Object.assign(new Error('Object does not exist'), { status: 422 });

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(undefined, 255);
        run.github.setReleases([aDraftRelease()]);
        run.github.createRef.rejects(refusal);
        thrown = await run.run(decide()).catch(ex => ex);
    });

    it('should fail with the refusal', () => {
        (thrown === refusal).should.be.true;
    });

    it('should not publish', () => {
        run.github.updateRelease.called.should.be.false;
    });
});

describe('when claiming the tag is refused for another reason while the tag is already at the decided commit', () => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let thrown: unknown;
    const refusal = Object.assign(new Error('Validation Failed'), { status: 422 });

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(undefined, 255);
        run.github.setReleases([aDraftRelease()]);
        run.tagAt({ type: 'commit', sha: decidedSha });
        run.github.createRef.rejects(refusal);
        thrown = await run.run(decide()).catch(ex => ex);
    });

    it('should fail with the refusal rather than accept the existing tag', () => {
        (thrown === refusal).should.be.true;
    });

    it('should not publish', () => {
        run.github.updateRelease.called.should.be.false;
    });
});

describe('when the publish response does not describe the decided release', () => {
    describe.each([
        ['another id', { id: 999 }],
        ['another tag', { tag_name: 'v9.9.9' }],
        ['still a draft', { draft: true }]
    ])('with %s', (_, response) => {
        let run: ReturnType<typeof aFinalizeRunWithGitHub>;
        let thrown: Error;

        beforeEach(async () => {
            run = aFinalizeRunWithGitHub(undefined, 255);
            const draft = aDraftRelease();
            run.github.setReleases([draft]);
            run.github.updateRelease.resolves({ data: { ...draft, draft: false, ...response } });
            thrown = await run.run(decide()).catch(ex => ex);
        });

        it('should fail saying the release needs manual attention', () => {
            thrown.message.should.include('255').and.include('v1.2.4').and.include('PUBLIC');
        });

        it('should not close any issues', () => {
            run.issues.close.called.should.be.false;
        });
    });
});
