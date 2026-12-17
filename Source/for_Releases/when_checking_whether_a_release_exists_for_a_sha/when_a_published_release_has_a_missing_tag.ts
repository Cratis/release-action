// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import sinon, { SinonSpy } from 'sinon';
import { afterEach, beforeEach, describe, it } from 'vitest';

import { Releases } from '../../Releases';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { aFakeOctokit } from '../../specs/aFakeOctokit';
import { anActionContext } from '../../specs/anActionContext';

describe.each([
    { scenario: 'no matching release', matches: false },
    { scenario: 'another release that targets the commit', matches: true }
])('when a published release has a missing tag and there is $scenario', ({ matches }) => {
    const id = 248;
    const tag = 'v1.2.4';
    const matchingTag = 'v1.2.3';
    const sha = 'abcabcabcabcabcabcabcabcabcabcabcabcabca';
    let releases: Releases;
    let result: boolean;
    let warn: SinonSpy;

    beforeEach(async () => {
        const fake = aFakeOctokit();
        const published = [{ id, tag_name: tag, target_commitish: 'main', draft: false, prerelease: false }];
        if (matches) {
            published.push({ id: 247, tag_name: matchingTag, target_commitish: 'main', draft: false, prerelease: false });
            fake.getRef.withArgs(sinon.match({ ref: `tags/${matchingTag}` })).resolves({ data: { object: { type: 'commit', sha } } });
        }
        fake.setReleases(published);
        fake.getRef.withArgs(sinon.match({ ref: `tags/${tag}` })).rejects({ status: 404 });
        const logger = new RecordingLogger();
        warn = sinon.spy(logger, 'warn');

        releases = new Releases(fake.octokit, anActionContext(), logger);
        result = await releases.existsForSha(sha);
    });

    afterEach(() => sinon.restore());

    it('should report whether another release exists for the commit', () => {
        result.should.equal(matches);
    });

    it('should warn with the tag and ID of the retired release', () => {
        warn.args.some(([message]) => typeof message === 'string' && message.includes(tag) && message.includes(String(id))).should.be.true;
    });

    it('should still use the retired release version for numbering', async () => {
        (await releases.getLatestReleaseVersion()).version.should.equal('1.2.4');
    });
});
