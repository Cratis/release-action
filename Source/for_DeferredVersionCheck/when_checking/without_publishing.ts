import { beforeEach, describe, it } from 'vitest';

import { ReleaseDecision, nothingToRelease } from '../../ReleaseDecision';
import { aDeferredCheck, otherSha } from '../given/a_deferred_check';

describe('when checking a deferred decision that publishes nothing', () => {
    let decision: ReleaseDecision;
    let result: ReleaseDecision;

    beforeEach(async () => {
        const { releases, check } = aDeferredCheck();
        releases.tagTargetOf.resolves(otherSha);
        decision = nothingToRelease('no-pull-request');
        result = await check.check(decision);
    });

    it('should keep the decision', () => {
        result.should.equal(decision);
    });
});
