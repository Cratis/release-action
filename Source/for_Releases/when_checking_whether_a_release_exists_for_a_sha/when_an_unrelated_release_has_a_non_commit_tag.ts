// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import sinon, { SinonSpy } from 'sinon';
import { beforeEach, describe, it } from 'vitest';

import { Releases } from '../../Releases';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { aFakeOctokit } from '../../specs/aFakeOctokit';
import { anActionContext } from '../../specs/anActionContext';

describe.each(['blob', 'tree'])('when an unrelated release has a tag pointing to a %s', type => {
    const id = 248;
    const tag = 'v1.2.4';
    let result: boolean;
    let warn: SinonSpy;

    beforeEach(async () => {
        const fake = aFakeOctokit();
        fake.setReleases([{ id, tag_name: tag, target_commitish: 'main', draft: false, prerelease: false }]);
        fake.getRef.resolves({ data: { object: { type, sha: 'cccccccccccccccccccccccccccccccccccccccc' } } });
        const logger = new RecordingLogger();
        warn = sinon.spy(logger, 'warn');

        const releases = new Releases(fake.octokit, anActionContext(), logger);
        result = await releases.existsForSha('abcabcabcabcabcabcabcabcabcabcabcabcabca');
    });

    it('should report that no release exists for the commit', () => {
        result.should.be.false;
    });

    it('should warn with the tag and ID of the broken release', () => {
        warn.args.some(([message]) => typeof message === 'string' && message.includes(tag) && message.includes(String(id))).should.be.true;
    });
});
