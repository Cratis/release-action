import { beforeEach, describe, it } from 'vitest';

import { Releases } from '../Releases';
import { RecordingLogger } from '../specs/RecordingLogger';
import { FakeOctokit, aFakeOctokit } from '../specs/aFakeOctokit';
import { anActionContext } from '../specs/anActionContext';

// The existence check can stop early, but the version check still needs all releases, including saved pages.
describe('when more than one check needs the releases', () => {
    const sha = 'abcabcabcabcabcabcabcabcabcabcabcabcabca';
    let fake: FakeOctokit;
    let version: string;

    beforeEach(async () => {
        fake = aFakeOctokit();
        fake.setReleasePages([
            [{ id: 2, tag_name: 'v1.2.3', target_commitish: sha, draft: false, prerelease: false }],
            [{ id: 1, tag_name: 'v2.0.0', target_commitish: 'cccccccccccccccccccccccccccccccccccccccc', draft: false, prerelease: false }]
        ]);

        const releases = new Releases(fake.octokit, anActionContext(), new RecordingLogger());
        await releases.existsForSha(sha);
        version = (await releases.getLatestReleaseVersion()).version;
    });

    it('should still find the highest version across all pages', () => {
        version.should.equal('2.0.0');
    });

    it('should fetch each page only once', () => {
        fake.listReleases.callCount.should.equal(2);
    });
});
