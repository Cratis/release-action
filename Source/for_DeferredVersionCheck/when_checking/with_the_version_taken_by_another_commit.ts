import { beforeEach, describe, it } from 'vitest';

import { ReleaseDecision } from '../../ReleaseDecision';
import { aDecision, aDeferredCheck, otherSha } from '../given/a_deferred_check';

// Publishing would put the version on artifacts built from a commit that can never get the release.
describe.each([
    ['a release for the tag', 'targetOf'],
    ['a tag without a release', 'tagTargetOf']
] as const)('when checking a deferred decision with %s at another commit', (_, claim) => {
    let result: ReleaseDecision;

    beforeEach(async () => {
        const { releases, check } = aDeferredCheck();
        releases[claim].resolves(otherSha);
        result = await check.check(aDecision());
    });

    it('should not publish', () => {
        result.shouldPublish.should.be.false;
    });

    it('should not create a release', () => {
        result.shouldCreateRelease.should.be.false;
    });

    it('should fail the step', () => {
        (result.failureMessage ?? '').should.not.be.empty;
    });

    it('should report an error', () => {
        result.reason.should.equal('error');
    });
});
