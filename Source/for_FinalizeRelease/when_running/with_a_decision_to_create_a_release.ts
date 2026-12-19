import { beforeEach, describe, it } from 'vitest';

import { FinalizeRelease } from '../../FinalizeRelease';
import { aFinalizeRun, decide, decidedNotes, decidedSha } from '../given/a_finalize_run';

describe('when finalizing a decision to create a release', () => {
    let run: ReturnType<typeof aFinalizeRun>;
    let result: Awaited<ReturnType<FinalizeRelease['run']>>;

    beforeEach(async () => {
        run = aFinalizeRun();
        result = await run.finalize.run(decide());
    });

    it('should create the release using the decision rather than the context SHA', () => {
        run.releases.create.firstCall.args[0].should.deep.include({ tag: 'v1.2.4', targetCommitish: decidedSha, notes: decidedNotes, isPrerelease: false });
    });

    it('should return the decided version and tag and report that the release was created', () => {
        result.should.deep.equal({ version: '1.2.4', tag: 'v1.2.4', outcome: 'created' });
    });

    it('should close the authorized resolved issue', () => {
        run.issues.close.calledOnceWith(12).should.be.true;
    });
});
