import { beforeEach, describe, it } from 'vitest';

import { Releases } from '../../Releases';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { FakeOctokit, aFakeOctokit } from '../../specs/aFakeOctokit';
import { anActionContext } from '../../specs/anActionContext';

describe('when checking whether a release exists for a sha that none targets', () => {
    let result: boolean;

    beforeEach(async () => {
        const fake: FakeOctokit = aFakeOctokit();
        fake.setReleases([
            { tag_name: 'v1.0.0', target_commitish: 'main', draft: false, prerelease: false }
        ]);
        fake.getRef.withArgs({ owner: 'cratis', repo: 'release-action', ref: 'tags/v1.0.0' })
            .resolves({ data: { object: { type: 'commit', sha: 'cccccccccccccccccccccccccccccccccccccccc' } } });

        const releases = new Releases(fake.octokit, anActionContext(), new RecordingLogger());
        result = await releases.existsForSha('abcabcabcabcabcabcabcabcabcabcabcabcabca');
    });

    it('should not exist', () => {
        result.should.be.false;
    });
});
