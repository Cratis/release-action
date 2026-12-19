import { beforeEach, describe, it } from 'vitest';

import { ReleasedVersion } from '../../ReleasedVersion';
import { Releases } from '../../Releases';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { FakeOctokit, aFakeOctokit } from '../../specs/aFakeOctokit';
import { anActionContext } from '../../specs/anActionContext';

// A release tag already found missing stays missing for the rest of the run, so the second check does not
// look it up again and fail on whatever the API answers the second time.
describe('when finding the version released for a sha after checking whether a release exists for it', () => {
    const sha = 'abcabcabcabcabcabcabcabcabcabcabcabcabca';
    let fake: FakeOctokit;
    let exists: boolean;
    let released: ReleasedVersion | undefined;

    beforeEach(async () => {
        fake = aFakeOctokit();
        fake.setReleases([
            { id: 2, tag_name: 'v1.2.5', target_commitish: 'main', draft: false, prerelease: false },
            { id: 1, tag_name: 'v1.2.4', target_commitish: sha, draft: false, prerelease: false }
        ]);
        fake.getRef.onFirstCall().rejects({ status: 404 });
        fake.getRef.onSecondCall().rejects({ status: 500 });
        const releases = new Releases(fake.octokit, anActionContext(), new RecordingLogger());

        exists = await releases.existsForSha(sha);
        released = await releases.releasedVersionFor(sha);
    });

    it('should find the release for the commit', () => {
        exists.should.be.true;
    });

    it('should not resolve a released version past the missing tag', () => {
        (released === undefined).should.be.true;
    });

    it('should look up the missing tag only once', () => {
        fake.getRef.callCount.should.equal(1);
    });
});
