// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, describe, it } from 'vitest';

import { Releases } from '../Releases';
import { RecordingLogger } from '../specs/RecordingLogger';
import { FakeOctokit, aFakeOctokit } from '../specs/aFakeOctokit';
import { anActionContext } from '../specs/anActionContext';

describe('when more than one check resolves the same annotated release tag', () => {
    const sha = 'abcabcabcabcabcabcabcabcabcabcabcabcabca';
    let fake: FakeOctokit;
    let exists: boolean;

    beforeEach(async () => {
        fake = aFakeOctokit();
        fake.setReleases([{ id: 1, tag_name: 'v1.2.4', target_commitish: 'main', draft: false, prerelease: false }]);
        fake.getRef.resolves({ data: { object: { type: 'tag', sha: 'cccccccccccccccccccccccccccccccccccccccc' } } });
        fake.getTag.resolves({ data: { object: { type: 'commit', sha } } });
        const releases = new Releases(fake.octokit, anActionContext(), new RecordingLogger());

        await releases.getLatestReleaseCommit();
        exists = await releases.existsForSha(sha);
    });

    it('should detect the release using the same commit', () => {
        exists.should.be.true;
    });

    it('should look up the tag ref only once', () => {
        fake.getRef.callCount.should.equal(1);
    });

    it('should dereference the annotated tag only once', () => {
        fake.getTag.callCount.should.equal(1);
    });
});
