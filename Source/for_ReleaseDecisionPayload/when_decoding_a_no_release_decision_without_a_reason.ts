import { beforeEach, describe, it } from 'vitest';

import { ReleaseDecision, nothingToRelease } from '../ReleaseDecision';
import { ReleaseDecisionPayload } from '../ReleaseDecisionPayload';
import { encodeJson } from './given/a_payload';

describe('when decoding a no-release decision without a reason', () => {
    let decision: ReleaseDecision;

    beforeEach(() => {
        const repository = 'cratis/release-action';
        const raw = encodeJson(JSON.stringify({ schema: 1, repository, createRelease: false }));
        decision = ReleaseDecisionPayload.decode(raw, repository);
    });

    it('should decide not to release and report the error reason', () => {
        decision.should.deep.equal(nothingToRelease('error'));
    });
});
