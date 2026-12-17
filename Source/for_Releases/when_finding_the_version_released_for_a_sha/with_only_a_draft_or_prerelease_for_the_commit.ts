// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, describe, it } from 'vitest';
import { should } from 'chai';

import { ReleasedVersion } from '../../ReleasedVersion';
import { Releases } from '../../Releases';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { aFakeOctokit } from '../../specs/aFakeOctokit';
import { anActionContext } from '../../specs/anActionContext';

describe.each([
    { kind: 'a draft', draft: true, prerelease: false },
    { kind: 'a prerelease', draft: false, prerelease: true }
])('when finding the version released for a sha with only $kind', ({ draft, prerelease }) => {
    let result: ReleasedVersion | undefined;

    beforeEach(async () => {
        const sha = 'abcabcabcabcabcabcabcabcabcabcabcabcabca';
        const fake = aFakeOctokit();
        fake.setReleases([{ tag_name: 'v1.2.4', target_commitish: sha, draft, prerelease }]);
        const releases = new Releases(fake.octokit, anActionContext(), new RecordingLogger());

        result = await releases.releasedVersionFor(sha);
    });

    it('should not return a released version', () => {
        should().equal(result, undefined);
    });
});
