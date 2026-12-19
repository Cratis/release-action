import { beforeEach, describe, it } from 'vitest';

import { FinalizeRelease } from '../../FinalizeRelease';
import { aDecisionToRelease } from '../../for_HandleRelease/given/a_recorded_decision';
import { aFinalizeRun, decide, decidedSha } from '../given/a_finalize_run';

// The release was created at the decided commit, then closing its issues failed; the re-run accepts the release
// and finishes the job. It closes only what the decision authorized and the published release itself names.
const decidedNotes = '- Fixed startup (#12)\n- Fixed shutdown (#13)\n- Fixed logging (#14)\n';
const publishedNotes = '- Fixed startup (#12)\n- Fixed shutdown (#13)\n';
const unreadable = new Error('Release notes unavailable');

describe.each([
    ['closing turned on', true, publishedNotes, [12]],
    ['closing turned off', false, publishedNotes, []],
    ['a published release that names none of them', true, '- Something else (#99)\n', []],
    ['a published release that names them only in a hidden comment', true, '<!-- - Fixed startup (#12) -->\n- Fixed shutdown (#13)\n', []],
    ['a published release that is gone', true, undefined, []],
    ['published release notes that cannot be read', true, unreadable, []]
] as const)('when re-running finalize after closing issues failed with %s', (_, closeResolvedIssues, published, closed) => {
    let run: ReturnType<typeof aFinalizeRun>;
    let result: Awaited<ReturnType<FinalizeRelease['run']>>;

    beforeEach(async () => {
        run = aFinalizeRun(closeResolvedIssues);
        run.releases.targetOf.resolves(decidedSha);
        if (published instanceof Error) run.releases.notesOf.rejects(published);
        else run.releases.notesOf.resolves(published);

        // #13 is named everywhere but was never authorized; #14 is authorized but the release never named it.
        result = await run.finalize.run(decide(aDecisionToRelease({
            targetCommitish: decidedSha,
            releaseNotes: decidedNotes,
            allowedIssueClosures: [12, 14]
        })));
    });

    it('should accept the release already made at the decided commit', () => {
        result.outcome.should.equal('already-released');
    });

    it('should not create a duplicate release', () => {
        run.releases.create.called.should.be.false;
    });

    it('should close only the authorized issues the published release names', () => {
        run.issues.close.getCalls().map(call => call.args[0]).should.deep.equal(closed);
    });
});
