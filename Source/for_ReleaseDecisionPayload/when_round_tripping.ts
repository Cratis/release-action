import { beforeEach, describe, it } from 'vitest';

import { ReleaseDecision, nothingToRelease } from '../ReleaseDecision';
import { ReleaseDecisionPayload } from '../ReleaseDecisionPayload';
import { aDecisionToRelease } from '../for_HandleRelease/given/a_recorded_decision';

const releaseNotes = '- Répare le démarrage 🚀 (#12)\n<!-- keep this comment -->\n';
const repository = 'cratis/release-action';
const tagPrefix = 'releases/v';
const single = aDecisionToRelease({ tag: `${tagPrefix}1.2.4`, releaseNotes, allowedIssueClosures: [] });
const decisions: [string, ReleaseDecision][] = [
    ['a single-PR release', single],
    ['a batch release', { ...single, pullRequests: [42, 43], allowedIssueClosures: [12], targetCommitish: 'a'.repeat(64) }],
    ['an explicit prerelease', { ...single, version: '1.3.0-rc.1', tag: `${tagPrefix}1.3.0-rc.1`, isPrerelease: true, reason: 'prerelease' }],
    ['a decision not to release', nothingToRelease('batched')]
];

const releaseFields = ({ shouldCreateRelease, version, tag, isPrerelease, targetCommitish, releaseNotes, allowedIssueClosures, pullRequests, reason }: ReleaseDecision) =>
    ({ shouldCreateRelease, version, tag, isPrerelease, targetCommitish, releaseNotes, allowedIssueClosures, pullRequests, reason });

describe.each(decisions)('when round-tripping %s', (_name, decision) => {
    let decoded: ReleaseDecision;

    beforeEach(() => {
        decoded = ReleaseDecisionPayload.decode(ReleaseDecisionPayload.encode(decision, { repository, tagPrefix }), repository);
    });

    it('should preserve the release decision fields', () => {
        releaseFields(decoded).should.deep.equal(releaseFields(decision));
    });
});
