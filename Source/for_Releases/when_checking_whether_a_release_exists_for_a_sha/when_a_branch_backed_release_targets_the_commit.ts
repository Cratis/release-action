// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, describe, it } from 'vitest';

import { Releases } from '../../Releases';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { FakeOctokit, aFakeOctokit } from '../../specs/aFakeOctokit';
import { anActionContext } from '../../specs/anActionContext';

describe('when a branch-backed release targets the commit after an unreadable release', () => {
    const sha = 'abcabcabcabcabcabcabcabcabcabcabcabcabca';
    const fromMain = (id: number, tag_name: string) => ({ id, tag_name, target_commitish: 'main', draft: false, prerelease: false });
    let fake: FakeOctokit;
    let result: boolean;

    beforeEach(async () => {
        fake = aFakeOctokit();
        fake.setReleasePages([
            [fromMain(4, 'v1.2.5')],
            [fromMain(3, 'v1.2.4'), fromMain(2, 'v1.2.3')],
            [fromMain(1, 'v1.2.2')]
        ]);
        fake.getRef.rejects({ status: 503 });
        fake.getRef.withArgs({ owner: 'cratis', repo: 'release-action', ref: 'tags/v1.2.4' })
            .resolves({ data: { object: { type: 'commit', sha } } });

        const releases = new Releases(fake.octokit, anActionContext(), new RecordingLogger());
        result = await releases.existsForSha(sha);
    });

    it('should find the release despite the earlier failure', () => {
        result.should.be.true;
    });

    it('should not look up the tags after the matching release', () => {
        fake.getRef.callCount.should.equal(2);
    });

    it('should not request another page after the matching release', () => {
        fake.listReleases.callCount.should.equal(2);
    });
});
