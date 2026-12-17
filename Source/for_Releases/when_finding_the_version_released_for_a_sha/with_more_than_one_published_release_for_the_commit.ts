// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, describe, it } from 'vitest';
import { should } from 'chai';
import sinon, { SinonSpy } from 'sinon';

import { ReleasedVersion } from '../../ReleasedVersion';
import { Releases } from '../../Releases';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { aFakeOctokit } from '../../specs/aFakeOctokit';
import { anActionContext } from '../../specs/anActionContext';

describe.each(['v1.2.5', 'invalid'])('when finding the version released for a sha with published tags v1.2.4 and %s', secondTag => {
    let result: ReleasedVersion | undefined;
    let warn: SinonSpy;

    beforeEach(async () => {
        const sha = 'abcabcabcabcabcabcabcabcabcabcabcabcabca';
        const fake = aFakeOctokit();
        fake.setReleases([
            { tag_name: 'v1.2.4', target_commitish: sha, draft: false, prerelease: false },
            { tag_name: secondTag, target_commitish: sha, draft: false, prerelease: false }
        ]);
        const logger = new RecordingLogger();
        warn = sinon.spy(logger, 'warn');
        const releases = new Releases(fake.octokit, anActionContext(), logger);

        result = await releases.releasedVersionFor(sha);
    });

    afterEach(() => sinon.restore());

    it('should not return a released version', () => {
        should().equal(result, undefined);
    });

    it('should warn about the ambiguous tags', () => {
        const warnings = warn.args.flat().join('\n');
        ['v1.2.4', secondTag].every(tag => warnings.includes(tag)).should.be.true;
    });
});
