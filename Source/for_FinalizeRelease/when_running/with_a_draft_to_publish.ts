import { beforeEach, describe, it } from 'vitest';

import { FinalizeRelease } from '../../FinalizeRelease';
import { aDecisionToRelease } from '../../for_HandleRelease/given/a_recorded_decision';
import { decide, decidedSha } from '../given/a_finalize_run';
import { aDraftRelease, aFinalizeRunWithGitHub } from '../given/a_finalize_run_with_github';

const notes = '- Fixed startup (#12)\n- Fixed shutdown (#13)\n- Fixed logging (#14)';
const publishedNotes = '- Fixed startup (#12)\n- Fixed shutdown (#13)';

describe.each([
    ['newer than the latest release', '1.2.4', 'v1.2.3', false, undefined],
    ['older than the latest release', '1.2.4', 'v1.3.0', false, 'false'],
    ['a prerelease', '1.2.4-rc.1', 'v1.3.0', true, undefined]
] as const)('when publishing a matching draft that is %s', (_, version, latest, isPrerelease, makeLatest) => {
    const tag = `v${version}`;
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let result: Awaited<ReturnType<FinalizeRelease['run']>>;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(undefined, 255);
        const draft = aDraftRelease({ tag_name: tag, prerelease: isPrerelease, body: publishedNotes });
        run.github.setReleases([
            draft,
            aDraftRelease({ id: 256, tag_name: latest, target_commitish: 'c'.repeat(40), draft: false })
        ]);
        run.github.updateRelease.resolves({ data: { ...draft, draft: false } });
        result = await run.run(decide(aDecisionToRelease({
            tag,
            version,
            isPrerelease,
            reason: isPrerelease ? 'prerelease' : 'release',
            targetCommitish: decidedSha,
            releaseNotes: notes,
            allowedIssueClosures: [12, 14]
        })));
    });

    it('should publish the draft in place without replacing its notes or assets', () => {
        run.github.updateRelease.firstCall.args[0].should.deep.equal({
            owner: 'cratis',
            repo: 'release-action',
            release_id: 255,
            tag_name: tag,
            draft: false,
            prerelease: isPrerelease,
            target_commitish: decidedSha,
            ...(makeLatest ? { make_latest: makeLatest } : {})
        });
    });

    it('should not create a new release', () => {
        run.github.createRelease.called.should.be.false;
    });

    it('should report that the draft was published', () => {
        result.should.deep.equal({ version, tag, outcome: 'published-draft', releaseId: 255 });
    });

    it('should close only the authorized issues the published release names', () => {
        run.issues.close.getCalls().map(call => call.args[0]).should.deep.equal([12]);
    });

    it('should close issues only after publishing the draft', () => {
        run.issues.close.firstCall.calledAfter(run.github.updateRelease.firstCall).should.be.true;
    });
});
