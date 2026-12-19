import { randomBytes } from 'node:crypto';
import { beforeEach, describe, it } from 'vitest';

import { ReleaseDecision } from '../ReleaseDecision';
import { ReleaseDecisionPayload } from '../ReleaseDecisionPayload';
import { aDecisionToRelease } from '../for_HandleRelease/given/a_recorded_decision';

describe('when encoding an oversized decision', () => {
    let decision: ReleaseDecision;

    beforeEach(() => {
        decision = aDecisionToRelease({ releaseNotes: randomBytes(150_000).toString('base64') });
    });

    it('should reject the decision and identify the size limit', () => {
        (() => ReleaseDecisionPayload.encode(decision, { repository: 'cratis/release-action', tagPrefix: 'v' })).should.throw(Error, '100000');
    });
});
