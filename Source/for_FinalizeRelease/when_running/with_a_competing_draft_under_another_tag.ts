import sinon from 'sinon';
import { beforeEach, describe, it } from 'vitest';

import { ReleaseAlreadyExistsForCommit } from '../../ReleaseAlreadyExistsForCommit';
import { decide, decidedSha } from '../given/a_finalize_run';
import { aDraftRelease, aFinalizeRunWithGitHub } from '../given/a_finalize_run_with_github';

describe.each([
    { reference: 'a full SHA', target: decidedSha },
    { reference: 'a branch', target: 'main' },
    { reference: 'a tag', target: 'candidate' },
    { reference: 'its existing release tag rather than its stored SHA', target: 'c'.repeat(40), hasTag: true }
])('when publishing by release-id and a draft under another tag targets the commit through $reference', ({ target, hasTag }) => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let failure: unknown;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(undefined, 255);
        const selected = aDraftRelease();
        const competing = aDraftRelease({ id: 256, tag_name: 'v1.2.3', target_commitish: target });
        run.github.setReleasePages([[selected], [competing]]);
        if (hasTag) {
            run.github.getRef.withArgs(sinon.match({ ref: 'tags/v1.2.3' })).resolves({ data: { object: { type: 'commit', sha: decidedSha } } });
        } else if (target !== decidedSha) {
            run.github.getCommit.withArgs(sinon.match({ ref: target })).resolves({ data: { sha: decidedSha } });
        }
        run.github.updateRelease.resolves({ data: { ...selected, draft: false } });
        failure = await run.run(decide()).then(() => undefined, (error: unknown) => error);
    });

    it('should fail because another release targets the commit', () => {
        (failure instanceof ReleaseAlreadyExistsForCommit).should.be.true;
    });

    it('should not claim the release tag', () => {
        run.github.createRef.called.should.be.false;
    });

    it('should not update the draft', () => {
        run.github.updateRelease.called.should.be.false;
    });
});

describe('when publishing by release-id and the target of a draft under another tag cannot be resolved', () => {
    const notFound = Object.assign(new Error('Not found'), { status: 404 });
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let failure: unknown;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(undefined, 255);
        const selected = aDraftRelease();
        run.github.setReleases([selected, aDraftRelease({ id: 256, tag_name: 'v1.2.3', target_commitish: 'deleted-branch' })]);
        run.github.getCommit.withArgs(sinon.match({ ref: 'deleted-branch' })).rejects(notFound);
        run.github.updateRelease.resolves({ data: { ...selected, draft: false } });
        failure = await run.run(decide()).then(() => undefined, (error: unknown) => error);
    });

    it('should fail closed with the lookup error as the cause', () => {
        (failure instanceof Error && failure.cause === notFound).should.be.true;
    });

    it('should not report a duplicate release', () => {
        (failure instanceof ReleaseAlreadyExistsForCommit).should.be.false;
    });

    it('should not claim the release tag', () => {
        run.github.createRef.called.should.be.false;
    });

    it('should not update the draft', () => {
        run.github.updateRelease.called.should.be.false;
    });
});
