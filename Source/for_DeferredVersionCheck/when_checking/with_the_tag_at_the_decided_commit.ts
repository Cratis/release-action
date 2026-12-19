import { beforeEach, describe, it } from 'vitest';

import { ReleaseDecision } from '../../ReleaseDecision';
import { aDecision, aDeferredCheck, decidedSha } from '../given/a_deferred_check';

// A re-run for the same commit finds its own tag; finalize creates the release on it.
describe('when checking a deferred decision with the tag at the decided commit', () => {
    let decision: ReleaseDecision;
    let result: ReleaseDecision;

    beforeEach(async () => {
        const { releases, check } = aDeferredCheck();
        releases.tagTargetOf.resolves(decidedSha.toUpperCase());
        decision = aDecision();
        result = await check.check(decision);
    });

    it('should keep the decision', () => {
        result.should.equal(decision);
    });
});
