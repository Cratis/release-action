import { DeferredVersionCheck } from '../../DeferredVersionCheck';
import { aDecisionToRelease } from '../../for_HandleRelease/given/a_recorded_decision';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { someReleases } from '../../specs/someReleases';

export const decidedSha = 'a'.repeat(40);
export const otherSha = 'b'.repeat(40);
export const aDecision = () => aDecisionToRelease({ targetCommitish: decidedSha });

export const aDeferredCheck = () => {
    const releases = someReleases();
    const check = new DeferredVersionCheck(releases, new RecordingLogger());
    return { releases, check };
};
