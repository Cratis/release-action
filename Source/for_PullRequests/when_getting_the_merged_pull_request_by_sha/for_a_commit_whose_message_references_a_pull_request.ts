import { beforeEach, describe, it } from 'vitest';

import { PullRequest } from '../../PullRequest';
import { PullRequests } from '../../PullRequests';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { aPullRequest } from '../../specs/aPullRequest';
import { FakeOctokit, aFakeOctokit } from '../../specs/aFakeOctokit';
import { anActionContext } from '../../specs/anActionContext';

// GitHub does not always list the pull request of a merge commit. The message of a merge commit starts with the
// pull request number, but anyone can write a commit message, so the pull request must confirm the commit.
describe('when getting the merged pull request by sha for a commit whose message references a pull request', () => {
    const sha = 'abcabcabcabcabcabcabcabcabcabcabcabcabca';
    let fake: FakeOctokit;

    const getFor = async (message: string, mergeCommitSha: string): Promise<PullRequest | undefined> => {
        fake.getCommit.resolves({ data: { commit: { message } } });
        fake.pullsGet.resolves({
            data: aPullRequest({
                number: 11, state: 'closed', merged: true, merged_at: '2026-07-23T10:00:00Z', merge_commit_sha: mergeCommitSha
            })
        });
        return await new PullRequests(fake.octokit, anActionContext(undefined, sha), new RecordingLogger()).getMergedPullRequest();
    };

    beforeEach(() => {
        fake = aFakeOctokit();
        fake.setAssociatedPullRequests([]);
    });

    it('should return the pull request that was merged as that commit', async () => {
        const result = await getFor('Merge pull request #11 from some/branch', sha);
        result?.number.should.equal(11);
    });

    it('should not return a pull request that was merged as another commit', async () => {
        const result = await getFor('Merge pull request #11 from some/branch', 'another-commit');
        (result === undefined).should.be.true;
    });

    it.each([
        'Improve the docs. Merge pull request #11 from some/branch',
        'Improve the docs\n\nMerge pull request #11 from some/branch'
    ])('should not return a pull request that is only mentioned in the message (%j)', async message => {
        const result = await getFor(message, sha);
        (result === undefined).should.be.true;
    });
});
