import { describe, it } from 'vitest';

import { ReleaseDecisionPayload } from '../ReleaseDecisionPayload';
import { aDecisionToRelease } from '../for_HandleRelease/given/a_recorded_decision';

// Finalize would refuse the payload after images may already be published, so the decide job must refuse it first.
describe('when encoding a decision with a tag prefix finalize cannot accept', () => {
    it('should reject a release decision and name the prefix', () => {
        (() => ReleaseDecisionPayload.encode(aDecisionToRelease({ tag: 'pkg@1.2.4' }), { repository: 'cratis/release-action', tagPrefix: 'pkg@' }))
            .should.throw(Error, 'pkg@');
    });

    it('should still encode a decision not to release', () => {
        (() => ReleaseDecisionPayload.encode(aDecisionToRelease({ shouldCreateRelease: false, reason: 'no-label' }), { repository: 'cratis/release-action', tagPrefix: 'pkg@' }))
            .should.not.throw();
    });
});
