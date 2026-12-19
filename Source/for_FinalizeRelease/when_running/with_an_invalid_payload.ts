import { beforeEach, describe, it } from 'vitest';

import { InvalidReleaseDecisionPayload } from '../../InvalidReleaseDecisionPayload';
import { aFinalizeRun } from '../given/a_finalize_run';

describe('when finalizing an invalid payload', () => {
    let run: ReturnType<typeof aFinalizeRun>;
    let thrown: unknown;

    beforeEach(async () => {
        run = aFinalizeRun();
        thrown = await run.finalize.run('not a release decision').catch(ex => ex);
    });

    it('should fail because the payload is invalid', () => {
        (thrown as InvalidReleaseDecisionPayload).should.be.instanceOf(InvalidReleaseDecisionPayload);
    });

    it('should not look up the tag', () => {
        run.releases.targetOf.called.should.be.false;
    });

    it('should not look up releases for the commit', () => {
        run.releases.existsForSha.called.should.be.false;
    });

    it('should not create a release', () => {
        run.releases.create.called.should.be.false;
    });

    it('should not close issues', () => {
        run.issues.close.called.should.be.false;
    });
});
