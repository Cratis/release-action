import sinon from 'sinon';

import { DeferredVersionCheck } from '../../DeferredVersionCheck';
import { ReleaseDecision } from '../../ReleaseDecision';
import { aDecisionToRelease } from '../../for_HandleRelease/given/a_recorded_decision';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { someReleases } from '../../specs/someReleases';

export const decidedSha = 'a'.repeat(40);
export const otherSha = 'b'.repeat(40);
export const aDecision = (overrides: Partial<ReleaseDecision> = {}) => aDecisionToRelease({ targetCommitish: decidedSha, ...overrides });

export const aDeferredCheck = () => {
    const releases = someReleases();
    const decisions = { record: sinon.stub(), read: sinon.stub().returns(undefined) };
    const check = new DeferredVersionCheck(releases, decisions, new RecordingLogger());
    return { releases, decisions, check };
};
