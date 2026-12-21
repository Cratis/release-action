import { beforeEach, describe, it } from 'vitest';

import { FinalizeRelease } from '../../FinalizeRelease';
import { decide, decidedNotes, decidedSha } from '../given/a_finalize_run';
import { aFinalizeRunWithGitHub } from '../given/a_finalize_run_with_github';

describe('when finalizing a decision to create a draft', () => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let result: Awaited<ReturnType<FinalizeRelease['run']>>;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(true);
        run.github.createRelease.resolves({ data: { id: 300 } });
        result = await run.run(decide());
    });

    it('should create a draft using the tag, commit and notes from the decision', () => {
        run.github.createRelease.firstCall.args[0].should.deep.include({
            draft: true,
            tag_name: 'v1.2.4',
            target_commitish: decidedSha,
            body: decidedNotes,
            prerelease: false
        });
    });

    it('should report that the draft was created', () => {
        result.should.deep.equal({ version: '1.2.4', tag: 'v1.2.4', outcome: 'draft-created', releaseId: 300 });
    });

    it('should not close any issues', () => {
        run.issues.close.called.should.be.false;
    });
});
