// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, describe, it } from 'vitest';
import { should } from 'chai';

import { ReleasedVersion } from '../../ReleasedVersion';
import { Releases } from '../../Releases';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { aFakeOctokit } from '../../specs/aFakeOctokit';
import { anActionContext } from '../../specs/anActionContext';

describe.each(['v1.2.4+ci.7', 'vv1.2.4', 'v=1.2.4', 'v1.2.4-rc.0'])('when finding the released version with tag %s', tag => {
    let result: ReleasedVersion | undefined;

    beforeEach(async () => {
        const sha = 'abcabcabcabcabcabcabcabcabcabcabcabcabca';
        const fake = aFakeOctokit();
        fake.setReleases([{ tag_name: tag, target_commitish: sha, draft: false, prerelease: false }]);
        const releases = new Releases(fake.octokit, anActionContext(), new RecordingLogger());

        result = await releases.releasedVersionFor(sha);
    });

    it('should not return a released version', () => {
        should().equal(result, undefined);
    });
});
