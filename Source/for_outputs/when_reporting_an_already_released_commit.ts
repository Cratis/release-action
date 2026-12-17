// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, describe, it, vi } from 'vitest';
import { setOutput } from '@actions/core';

import { nothingToRelease } from '../ReleaseDecision';
import { setOutputsFrom } from '../outputs';
import { summaryRowsFor } from '../summary';

vi.mock('@actions/core', async importOriginal => ({
    ...await importOriginal<typeof import('@actions/core')>(), setOutput: vi.fn()
}));

describe('when reporting an already released commit with a published version', () => {
    const decision = { ...nothingToRelease('already-released'), releasedVersion: '1.2.4', releasedTag: 'v1.2.4' };

    beforeEach(() => {
        vi.mocked(setOutput).mockClear();
        setOutputsFrom(decision);
    });

    it('should expose the released version and tag without changing the existing outputs', () => {
        vi.mocked(setOutput).mock.calls.should.deep.equal([
            ['version', ''],
            ['tag', ''],
            ['should-publish', false],
            ['prerelease', false],
            ['isolated-for-pull-request', false],
            ['previous-version', ''],
            ['reason', 'already-released'],
            ['released-version', '1.2.4'],
            ['released-tag', 'v1.2.4']
        ]);
    });

    it('should show the released version and tag in the summary', () => {
        summaryRowsFor(decision).should.deep.include(['Released version', '1.2.4 (v1.2.4)']);
    });
});

describe.each(['already-released', 'no-label'] as const)('when reporting %s without a published version', reason => {
    const decision = nothingToRelease(reason);

    beforeEach(() => {
        vi.mocked(setOutput).mockClear();
        setOutputsFrom(decision);
    });

    it('should expose empty released version and tag outputs', () => {
        vi.mocked(setOutput).mock.calls.should.deep.include.members([['released-version', ''], ['released-tag', '']]);
    });

    it('should not show a released version in the summary', () => {
        summaryRowsFor(decision).map(row => row[0]).should.not.include('Released version');
    });
});
