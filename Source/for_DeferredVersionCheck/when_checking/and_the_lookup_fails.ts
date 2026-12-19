import { beforeEach, describe, it } from 'vitest';

import { ReleaseDecision } from '../../ReleaseDecision';
import { aDecision, aDeferredCheck } from '../given/a_deferred_check';

// Not knowing whether the version is taken must never let artifacts be published under it.
describe('when checking a deferred decision and the lookup fails', () => {
    let result: ReleaseDecision;

    beforeEach(async () => {
        const { releases, check } = aDeferredCheck();
        releases.tagTargetOf.rejects({ status: 500 });
        result = await check.check(aDecision());
    });

    it('should not publish', () => {
        result.shouldPublish.should.be.false;
    });

    it('should fail the step', () => {
        (result.failureMessage ?? '').should.not.be.empty;
    });
});
