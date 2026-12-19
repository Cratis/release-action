import { SinonStub } from 'sinon';
import { beforeEach, describe, it } from 'vitest';

import { ReleaseDecision } from '../../ReleaseDecision';
import { aDecision, aDeferredCheck, decidedSha } from '../given/a_deferred_check';

// A re-run for the same commit finds its own tag; finalize creates the release on it. A prerelease normally has
// no tag at all.
describe.each([
    ['the release and tag at the decided commit', decidedSha, decidedSha.toUpperCase(), false],
    ['a prerelease publish with no tag', undefined, undefined, true]
] as const)('when checking a deferred decision with %s', (_, releaseTarget, tagTarget, isPrerelease) => {
    let decision: ReleaseDecision;
    let result: ReleaseDecision;
    let record: SinonStub;

    beforeEach(async () => {
        const { releases, decisions, check } = aDeferredCheck();
        releases.targetOf.resolves(releaseTarget);
        releases.tagTargetOf.resolves(tagTarget);
        record = decisions.record;
        decision = aDecision(isPrerelease ? { isPrerelease, shouldCreateRelease: false } : {});
        result = await check.check(decision);
    });

    it('should keep the decision', () => {
        result.should.equal(decision);
    });

    it('should record the decision for later steps', () => {
        record.getCalls().map(call => call.args[0]).should.deep.equal([decision]);
    });
});
