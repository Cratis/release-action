import { setOutput } from '@actions/core';
import { afterEach, beforeEach, describe, it, vi } from 'vitest';

import { aDecisionToRelease } from '../for_HandleRelease/given/a_recorded_decision';
import { setOutputsFrom } from '../outputs';

vi.mock('@actions/core', () => ({ setOutput: vi.fn() }));

describe('when setting the release decision output', () => {
    const payload = 'a-release-decision-payload';

    beforeEach(() => setOutputsFrom(aDecisionToRelease(), payload));
    afterEach(() => { vi.clearAllMocks(); });

    it('should write the release decision payload', () => {
        vi.mocked(setOutput).mock.calls.should.deep.include(['release-decision', payload]);
    });
});
