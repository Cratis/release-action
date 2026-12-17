// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, describe, it } from 'vitest';

import { Releases } from '../../Releases';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { aFakeOctokit } from '../../specs/aFakeOctokit';
import { anActionContext } from '../../specs/anActionContext';

const sha = 'abcabcabcabcabcabcabcabcabcabcabcabcabca';
let releases: Releases;
let fake: ReturnType<typeof aFakeOctokit>;

beforeEach(() => {
    fake = aFakeOctokit();
    fake.setReleases([{ tag_name: 'v1.2.4', target_commitish: 'main', draft: false, prerelease: false }]);
    releases = new Releases(fake.octokit, anActionContext(), new RecordingLogger());
});

describe('when its tag points at the commit', () => {
    let result: boolean;

    beforeEach(async () => {
        fake.getRef.withArgs({ owner: 'cratis', repo: 'release-action', ref: 'tags/v1.2.4' })
            .resolves({ data: { object: { type: 'commit', sha } } });
        result = await releases.existsForSha(sha);
    });

    it('should find a release for the commit', () => {
        result.should.be.true;
    });
});

describe('when its tag cannot be found', () => {
    let failure: unknown;

    beforeEach(async () => {
        fake.getRef.rejects({ status: 404 });
        failure = await releases.existsForSha(sha).then(() => undefined, (error: unknown) => error);
    });

    it('should fail rather than report that no release exists', () => {
        (failure instanceof Error).should.be.true;
    });
});
