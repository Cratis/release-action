import { afterEach, beforeEach, describe, it, vi } from 'vitest';

import { inputs } from '../inputs';

describe('when reading the defer-release input', () => {
    afterEach(() => { vi.unstubAllEnvs(); });

    describe.each([
        { value: undefined, expected: false },
        { value: 'false', expected: false },
        { value: 'true', expected: true },
        { value: ' TRUE ', expected: true }
    ])('with input $value', ({ value, expected }) => {
        let deferred: boolean | undefined;

        beforeEach(() => {
            vi.stubEnv('INPUT_DEFER-RELEASE', value);
            deferred = inputs.deferRelease;
        });

        it('should only defer when explicitly enabled', () => {
            (deferred as boolean).should.equal(expected);
        });
    });

    it('should reject an invalid boolean', () => {
        vi.stubEnv('INPUT_DEFER-RELEASE', 'yes');
        (() => inputs.deferRelease).should.throw(Error);
    });
});
