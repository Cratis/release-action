import { beforeEach, describe, it } from 'vitest';

import { FinalizeRelease } from '../../FinalizeRelease';
import { decide } from '../given/a_finalize_run';
import { aDraftRelease, aFinalizeRunWithGitHub } from '../given/a_finalize_run_with_github';

describe('when re-running finalize after publishing a draft but failing to close its issues', () => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let result: Awaited<ReturnType<FinalizeRelease['run']>>;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(undefined, 255);
        const draft = aDraftRelease();
        const published = { ...draft, draft: false };
        run.github.setReleases([draft]);
        run.github.updateRelease.resolves({ data: published });
        run.issues.close.onFirstCall().rejects(new Error('Could not close issue'));
        const decision = decide();
        await run.run(decision);

        run.github.setReleases([published]);
        run.github.getReleaseByTag.resolves({ data: published });
        result = await run.run(decision);
    });

    it('should report that the release already exists', () => {
        result.outcome.should.equal('already-released');
    });

    it('should not update the release again', () => {
        run.github.updateRelease.calledOnce.should.be.true;
    });

    it('should retry closing the authorized issue', () => {
        run.issues.close.secondCall.args[0].should.equal(12);
    });
});
