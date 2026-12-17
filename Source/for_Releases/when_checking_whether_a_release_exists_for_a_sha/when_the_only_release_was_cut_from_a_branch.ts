// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, describe, it } from 'vitest';

import { Releases } from '../../Releases';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { aFakeOctokit } from '../../specs/aFakeOctokit';
import { anActionContext } from '../../specs/anActionContext';

const sha = 'abcabcabcabcabcabcabcabcabcabcabcabcabca';
const tag = 'v1.2.4';
const id = 248;

describe.each(['503 when reading the ref', '404 when dereferencing an annotated tag'])('when resolving the only release tag returns %s', scenario => {
    let failure: unknown;

    beforeEach(async () => {
        const fake = aFakeOctokit();
        fake.setReleases([{ id, tag_name: tag, target_commitish: 'main', draft: false, prerelease: false }]);
        if (scenario === '503 when reading the ref') {
            fake.getRef.rejects({ status: 503 });
        } else {
            fake.getRef.resolves({ data: { object: { type: 'tag', sha: 'dddddddddddddddddddddddddddddddddddddddd' } } });
            fake.getTag.rejects({ status: 404 });
        }

        const releases = new Releases(fake.octokit, anActionContext(), new RecordingLogger());
        failure = await releases.existsForSha(sha).then(() => undefined, (error: unknown) => error);
    });

    it('should fail rather than report that no release exists', () => {
        (failure instanceof Error).should.be.true;
    });

    it('should identify the tag of the release in the error', () => {
        String(failure).should.include(tag);
    });

    it('should identify the ID of the release in the error', () => {
        String(failure).should.include(String(id));
    });
});
