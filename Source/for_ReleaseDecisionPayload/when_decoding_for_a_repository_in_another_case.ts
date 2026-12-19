import { beforeEach, describe, it } from 'vitest';

import { ReleaseDecision } from '../ReleaseDecision';
import { ReleaseDecisionPayload } from '../ReleaseDecisionPayload';
import { aPayload } from './given/a_payload';

describe('when decoding for a repository in another case', () => {
    let decision: ReleaseDecision;

    beforeEach(() => {
        decision = ReleaseDecisionPayload.decode(aPayload({ repository: 'Cratis/Release-Action' }), 'cratis/release-action');
    });

    it('should accept the release decision', () => {
        decision.shouldCreateRelease.should.be.true;
    });
});
