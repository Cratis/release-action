import sinon from 'sinon';
import { beforeEach, describe, it } from 'vitest';

import { FinalizeRelease } from '../../FinalizeRelease';
import { decide, decidedSha } from '../given/a_finalize_run';
import { aDraftRelease, aFinalizeRunWithGitHub } from '../given/a_finalize_run_with_github';

describe.each([
    ['no tag yet', undefined],
    ['the tag already at the decided commit', { type: 'commit', sha: decidedSha }],
    ['an annotated tag peeling to the decided commit', { type: 'tag', sha: 'e'.repeat(40) }]
] as const)('when publishing the draft named by release-id with %s', (_, tag) => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let result: Awaited<ReturnType<FinalizeRelease['run']>>;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(undefined, 255);
        const draft = aDraftRelease();
        run.github.setReleases([draft]);
        run.github.updateRelease.resolves({ data: { ...draft, draft: false } });
        if (tag) run.tagAt(tag);
        run.github.getTag.resolves({ data: { object: { type: 'commit', sha: decidedSha } } });
        result = await run.run(decide());
    });

    it('should publish exactly the draft with that id', () => {
        run.github.updateRelease.calledOnce.should.be.true;
        run.github.updateRelease.firstCall.args[0].release_id.should.equal(255);
    });

    it('should claim the tag at the decided commit without forcing it', () => {
        if (tag) { run.github.createRef.firstCall.args[0].should.deep.include({ ref: 'refs/tags/v1.2.4', sha: decidedSha }); return; }
        run.github.createRef.firstCall.args[0].should.deep.equal({ owner: 'cratis', repo: 'release-action', ref: 'refs/tags/v1.2.4', sha: decidedSha });
    });

    it('should never create a release', () => {
        run.github.createRelease.called.should.be.false;
    });

    it('should report the published draft and its id', () => {
        result.should.deep.equal({ version: '1.2.4', tag: 'v1.2.4', outcome: 'published-draft', releaseId: 255 });
    });
});

describe('when publishing by release-id and another draft has its release tag at a different commit', () => {
    let run: ReturnType<typeof aFinalizeRunWithGitHub>;
    let result: Awaited<ReturnType<FinalizeRelease['run']>>;

    beforeEach(async () => {
        run = aFinalizeRunWithGitHub(undefined, 255);
        const selected = aDraftRelease();
        run.github.setReleasePages([[selected], [aDraftRelease({ id: 256, tag_name: 'v1.2.3' })]]);
        run.github.getRef.withArgs(sinon.match({ ref: 'tags/v1.2.3' })).resolves({ data: { object: { type: 'commit', sha: 'c'.repeat(40) } } });
        run.github.updateRelease.resolves({ data: { ...selected, draft: false } });
        result = await run.run(decide());
    });

    it('should publish the selected draft without counting it as its own competitor', () => {
        result.should.deep.include({ outcome: 'published-draft', releaseId: 255 });
    });

    it('should fetch each release page only once', () => {
        run.github.listReleases.callCount.should.equal(2);
    });
});
