// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, describe, it } from 'vitest';
import { should } from 'chai';

import { ReleasedVersion } from '../../ReleasedVersion';
import { Releases } from '../../Releases';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { aFakeOctokit } from '../../specs/aFakeOctokit';
import { anActionContext } from '../../specs/anActionContext';

describe.each(['ref', 'annotated tag'])('when another published release has a missing %s', missing => {
    let result: ReleasedVersion | undefined;

    beforeEach(async () => {
        const sha = 'abcabcabcabcabcabcabcabcabcabcabcabcabca';
        const fake = aFakeOctokit();
        fake.setReleases([
            { tag_name: 'v1.2.4', target_commitish: sha, draft: false, prerelease: false },
            { tag_name: 'v1.2.5', target_commitish: 'main', draft: false, prerelease: false }
        ]);
        if (missing === 'ref') {
            fake.getRef.rejects({ status: 404 });
        } else {
            fake.getRef.resolves({ data: { object: { type: 'tag', sha: 'dddddddddddddddddddddddddddddddddddddddd' } } });
            fake.getTag.rejects({ status: 404 });
        }
        const releases = new Releases(fake.octokit, anActionContext(), new RecordingLogger());

        result = await releases.releasedVersionFor(sha);
    });

    it('should not return a released version', () => {
        should().equal(result, undefined);
    });
});
