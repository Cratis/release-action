import { beforeEach, describe, it } from 'vitest';

import { FinalizeRelease } from '../../FinalizeRelease';
import { decide } from '../given/a_finalize_run';
import { aDraftRelease, aFinalizeRunWithGitHub } from '../given/a_finalize_run_with_github';

// Finalize before the draft input existed went straight to release creation (v1.7.x); omitting the input or
// setting it to false must keep that, whatever drafts the repository holds.
describe.each([undefined, false])('when finalizing with draft: %s and a matching draft is present', draft => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let result: Awaited<ReturnType<FinalizeRelease['run']>>;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(draft);
        run.github.setReleases([aDraftRelease()]);
        result = await run.run(decide());
    });

    it('should not publish the draft', () => {
        run.github.updateRelease.called.should.be.false;
    });

    it('should never report a published draft', () => {
        result.outcome.should.not.equal('published-draft');
    });

    it('should not look the draft up by id or claim a tag for it', () => {
        run.github.createRef.called.should.be.false;
    });

    it('should not close any issues for the draft', () => {
        run.issues.close.called.should.be.false;
    });
});

describe.each([undefined, false])('when finalizing with draft: %s and a draft only for another tag is present', draft => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let result: Awaited<ReturnType<FinalizeRelease['run']>>;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(draft);
        run.github.setReleases([aDraftRelease({ tag_name: 'v1.2.3', target_commitish: 'c'.repeat(40) })]);
        result = await run.run(decide());
    });

    it('should create the public release as before', () => {
        result.outcome.should.equal('created');
    });

    it('should not create it as a draft', () => {
        (run.github.createRelease.firstCall.args[0].draft ?? false).should.be.false;
    });

    it('should not report a release id', () => {
        (result.releaseId === undefined).should.be.true;
    });
});
