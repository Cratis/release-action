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

export const aFinalizeRunWithGitHub = (draft: boolean) => {
    const github = aFakeOctokit();
    const issues = someIssues();
    const context = anActionContext(undefined, 'b'.repeat(40));
    const logger = new RecordingLogger();
    const releasesFor = (prefix: string) => new Releases(github.octokit, context, logger, prefix);
    const notFound = Object.assign(new Error('Not found'), { status: 404 });
    github.getReleaseByTag.rejects(notFound);
    github.getRef.rejects(notFound);
    const finalize = new FinalizeRelease(releasesFor, issues, context, logger, true);
    return { run: (payload: string) => finalize.run(payload, draft), github, issues };
};
