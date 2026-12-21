import { setOutput } from '@actions/core';
import { afterEach, beforeEach, describe, it, vi } from 'vitest';

import { setFinalizeOutputsFrom } from '../outputs';

vi.mock('@actions/core', () => ({ setOutput: vi.fn() }));

describe('when setting the finalize outputs', () => {
    beforeEach(() => setFinalizeOutputsFrom({ version: '1.2.4', tag: 'v1.2.4', outcome: 'created' }));
    afterEach(() => { vi.clearAllMocks(); });

    it('should write the version', () => {
        vi.mocked(setOutput).mock.calls.should.deep.include(['version', '1.2.4']);
    });

    it('should write the tag', () => {
        vi.mocked(setOutput).mock.calls.should.deep.include(['tag', 'v1.2.4']);
    });

    it('should write the outcome', () => {
        vi.mocked(setOutput).mock.calls.should.deep.include(['outcome', 'created']);
    });

    it('should not write a release id when there is none', () => {
        vi.mocked(setOutput).mock.calls.map(call => call[0]).should.not.include('release-id');
    });
});

describe('when setting the finalize outputs for a draft', () => {
    beforeEach(() => setFinalizeOutputsFrom({ version: '1.2.4', tag: 'v1.2.4', outcome: 'draft-created', releaseId: 255 }));
    afterEach(() => { vi.clearAllMocks(); });

    it('should write the release id', () => {
        vi.mocked(setOutput).mock.calls.should.deep.include(['release-id', 255]);
    });
});
