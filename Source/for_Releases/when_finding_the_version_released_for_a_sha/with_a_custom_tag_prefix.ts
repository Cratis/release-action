// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, describe, it } from 'vitest';
import { should } from 'chai';

import { ReleasedVersion } from '../../ReleasedVersion';
import { Releases } from '../../Releases';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { aFakeOctokit } from '../../specs/aFakeOctokit';
import { anActionContext } from '../../specs/anActionContext';

describe('when finding the version released for a sha with a custom tag prefix', () => {
    let result: ReleasedVersion | undefined;

    beforeEach(async () => {
        const sha = 'abcabcabcabcabcabcabcabcabcabcabcabcabca';
        const fake = aFakeOctokit();
        fake.setReleases([{ tag_name: 'release-2.0.0', target_commitish: sha, draft: false, prerelease: false }]);
        const releases = new Releases(fake.octokit, anActionContext(), new RecordingLogger(), 'release-');

        result = await releases.releasedVersionFor(sha);
    });

    it('should strip the custom prefix from the version', () => {
        should().equal(result?.version, '2.0.0');
    });

    it('should preserve the tag', () => {
        should().equal(result?.tag, 'release-2.0.0');
    });
});
