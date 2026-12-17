import { beforeEach, describe, it } from 'vitest';

import { Releases } from '../../Releases';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { FakeOctokit, aFakeOctokit } from '../../specs/aFakeOctokit';
import { anActionContext } from '../../specs/anActionContext';

describe.each([1, 2, 16])('when finding what a branch-backed release points at through %i annotated tags', depth => {
    const commit = 'cccccccccccccccccccccccccccccccccccccccc';
    const tagSha = (index: number) => index.toString(16).padStart(40, '0');
    let result: string | undefined;

    beforeEach(async () => {
        const fake: FakeOctokit = aFakeOctokit();
        fake.getReleaseByTag.resolves({ data: { tag_name: 'v1.2.4', target_commitish: 'main' } });
        fake.getRef.resolves({ data: { object: { type: 'tag', sha: tagSha(1) } } });
        for (let index = 1; index < depth; index++) {
            fake.getTag.withArgs({ owner: 'cratis', repo: 'release-action', tag_sha: tagSha(index) })
                .resolves({ data: { object: { type: 'tag', sha: tagSha(index + 1) } } });
        }
        fake.getTag.withArgs({ owner: 'cratis', repo: 'release-action', tag_sha: tagSha(depth) })
            .resolves({ data: { object: { type: 'commit', sha: commit } } });

        const releases = new Releases(fake.octokit, anActionContext(), new RecordingLogger());
        result = await releases.targetOf('v1.2.4');
    });

    it('should find the commit the annotated tag points at', () => {
        (result as string).should.equal(commit);
    });
});
