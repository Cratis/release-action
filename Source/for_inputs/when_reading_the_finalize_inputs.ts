import { afterEach, describe, it, vi } from 'vitest';

import { readFinalizeOptions } from '../finalizeOptions';

describe('when reading the finalize inputs', () => {
    afterEach(() => { vi.unstubAllEnvs(); });

    describe.each([
        { draft: undefined, releaseId: undefined, expected: { draft: undefined, releaseId: undefined } },
        { draft: '', releaseId: '', expected: { draft: undefined, releaseId: undefined } },
        { draft: 'false', releaseId: undefined, expected: { draft: false, releaseId: undefined } },
        { draft: 'true', releaseId: undefined, expected: { draft: true, releaseId: undefined } },
        { draft: undefined, releaseId: ' 255 ', expected: { draft: undefined, releaseId: 255 } },
        { draft: 'false', releaseId: '255', expected: { draft: false, releaseId: 255 } }
    ])('with draft $draft and release-id $releaseId', ({ draft, releaseId, expected }) => {
        it('should read them, leaving an omitted draft undecided', () => {
            vi.stubEnv('INPUT_DRAFT', draft);
            vi.stubEnv('INPUT_RELEASE-ID', releaseId);
            readFinalizeOptions().should.deep.equal(expected);
        });
    });

    describe.each(['abc', '0', '-3', '1.5', '9007199254740993'])('with release-id %s', releaseId => {
        it('should reject it', () => {
            vi.stubEnv('INPUT_RELEASE-ID', releaseId);
            (() => readFinalizeOptions()).should.throw(/release-id/);
        });
    });

    it('should reject an invalid draft', () => {
        vi.stubEnv('INPUT_DRAFT', 'yes');
        (() => readFinalizeOptions()).should.throw(/draft/);
    });
});
