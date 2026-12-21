import { FinalizeRelease } from '../../FinalizeRelease';
import { Releases } from '../../Releases';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { aFakeOctokit } from '../../specs/aFakeOctokit';
import { anActionContext } from '../../specs/anActionContext';
import { someIssues } from '../../specs/someIssues';
import { decidedNotes, decidedSha } from './a_finalize_run';

const draftRelease = {
    id: 255,
    name: 'Release v1.2.4',
    tag_name: 'v1.2.4',
    target_commitish: decidedSha,
    body: decidedNotes,
    draft: true,
    prerelease: false
};

export const aDraftRelease = (overrides: Partial<typeof draftRelease> = {}) => ({ ...draftRelease, ...overrides });

type TagObject = { type: 'commit' | 'tag', sha: string };

/**
 * A finalize run against a fake GitHub that keeps the state of one tag ref: absent until it is created through
 * the API or placed with `tagAt`, and then readable and rejecting a second create like GitHub does.
 */
export const aFinalizeRunWithGitHub = (draft?: boolean, releaseId?: number) => {
    const github = aFakeOctokit();
    const issues = someIssues();
    const context = anActionContext(undefined, 'b'.repeat(40));
    const logger = new RecordingLogger();
    const releasesFor = (prefix: string) => new Releases(github.octokit, context, logger, prefix);
    const notFound = Object.assign(new Error('Not found'), { status: 404 });
    let tag: TagObject | undefined;
    github.getReleaseByTag.rejects(notFound);
    github.getRef.callsFake(() => tag ? Promise.resolve({ data: { object: tag } }) : Promise.reject(notFound));
    github.createRef.callsFake(({ sha }: { sha: string }) => {
        if (tag) return Promise.reject(Object.assign(new Error('Reference already exists'), { status: 422 }));
        tag = { type: 'commit', sha };
        return Promise.resolve({ data: {} });
    });
    const finalize = new FinalizeRelease(releasesFor, issues, context, logger, true);
    return {
        run: (payload: string) => finalize.run(payload, draft, releaseId),
        tagAt: (object: TagObject) => { tag = object; },
        github,
        issues
    };
};
