// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, describe, it } from 'vitest';
import { should } from 'chai';

import { ReleasedVersion } from '../../ReleasedVersion';
import { Releases } from '../../Releases';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { FakeOctokit, aFakeOctokit } from '../../specs/aFakeOctokit';
import { anActionContext } from '../../specs/anActionContext';

describe('when finding the version released for a sha with one published release', () => {
    const sha = 'abcabcabcabcabcabcabcabcabcabcabcabcabca';
    let fake: FakeOctokit;
    let result: ReleasedVersion | undefined;

    beforeEach(async () => {
        fake = aFakeOctokit();
        fake.setReleases([
            { tag_name: 'v1.2.5', target_commitish: 'main', draft: false, prerelease: false },
            { tag_name: 'v1.2.6', target_commitish: sha, draft: true, prerelease: false },
            { tag_name: 'v1.2.7-rc.0', target_commitish: sha, draft: false, prerelease: true },
            { tag_name: 'v1.2.4', target_commitish: sha, draft: false, prerelease: false }
        ]);
        fake.getRef.withArgs({ owner: 'cratis', repo: 'release-action', ref: 'tags/v1.2.5' })
            .resolves({ data: { object: { type: 'commit', sha: 'cccccccccccccccccccccccccccccccccccccccc' } } });
        const releases = new Releases(fake.octokit, anActionContext(), new RecordingLogger());
        await releases.existsForSha(sha);

        result = await releases.releasedVersionFor(sha);
    });

    it('should return the published version', () => {
        should().equal(result?.version, '1.2.4');
    });

    it('should return the published tag', () => {
        should().equal(result?.tag, 'v1.2.4');
    });

    it('should reuse the releases already listed for the existence check', () => {
        fake.listReleases.callCount.should.equal(1);
    });
});
