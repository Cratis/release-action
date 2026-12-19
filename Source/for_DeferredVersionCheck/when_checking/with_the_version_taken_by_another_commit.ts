import { SinonStub } from 'sinon';
import { beforeEach, describe, it } from 'vitest';

import { ReleaseDecision } from '../../ReleaseDecision';
import { aDecision, aDeferredCheck, decidedSha, otherSha } from '../given/a_deferred_check';

// Publishing would put the version on artifacts built from a commit that can never get the release.
describe.each([
    ['a release for the tag at another commit', otherSha, undefined, false],
    ['a tag without a release at another commit', undefined, otherSha, false],
    ['a release at this commit but its tag moved to another commit', decidedSha, otherSha, false],
    ['a prerelease publish whose tag is at another commit', undefined, otherSha, true]
] as const)('when checking a deferred decision with %s', (_, releaseTarget, tagTarget, isPrerelease) => {
    let result: ReleaseDecision;
    let record: SinonStub;

    beforeEach(async () => {
        const { releases, decisions, check } = aDeferredCheck();
        releases.targetOf.resolves(releaseTarget);
        releases.tagTargetOf.resolves(tagTarget);
        record = decisions.record;
        result = await check.check(aDecision(isPrerelease ? { isPrerelease, shouldCreateRelease: false } : {}));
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

    it('should record only the rejected decision for later steps', () => {
        record.getCalls().map(call => call.args[0]).should.deep.equal([result]);
    });
});
