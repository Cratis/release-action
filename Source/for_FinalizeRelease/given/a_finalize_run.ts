import { FinalizeRelease } from '../../FinalizeRelease';
import { ReleaseDecision } from '../../ReleaseDecision';
import { ReleaseDecisionPayload } from '../../ReleaseDecisionPayload';
import { aDecisionToRelease } from '../../for_HandleRelease/given/a_recorded_decision';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { anActionContext } from '../../specs/anActionContext';
import { someIssues } from '../../specs/someIssues';
import { someReleases } from '../../specs/someReleases';

export const decidedSha = 'a'.repeat(40);
export const decidedNotes = '- Résolved startup failure (#12)\n';
export const decide = (decision: ReleaseDecision = aDecisionToRelease({
    targetCommitish: decidedSha,
    releaseNotes: decidedNotes,
    allowedIssueClosures: [12],
    pullRequests: [42, 43]
})) => ReleaseDecisionPayload.encode(decision, { repository: 'cratis/release-action', tagPrefix: 'v' });

export const aFinalizeRun = (closeResolvedIssues = true) => {
    const releases = someReleases();
    const issues = someIssues();
    const context = anActionContext(undefined, 'b'.repeat(40));
    const tagPrefixes: string[] = [];
    const releasesFor = (tagPrefix: string) => {
        tagPrefixes.push(tagPrefix);
        return releases;
    };
    const finalize = new FinalizeRelease(releasesFor, issues, context, new RecordingLogger(), closeResolvedIssues);
    return { releases, issues, finalize, tagPrefixes };
};
