import { describe, it } from 'vitest';

import { InvalidReleaseDecisionPayload } from '../InvalidReleaseDecisionPayload';
import { ReleaseDecisionPayload } from '../ReleaseDecisionPayload';
import { aPayload, encodeJson } from './given/a_payload';

describe('when decoding an invalid payload', () => {
    it.each([
        ['empty input', ''],
        ['whitespace', '   '],
        ['unencoded text', 'not-a-payload'],
        ['compressed non-JSON', encodeJson('not json')],
        ['an array', encodeJson('[]')],
        ['null', encodeJson('null')],
        ['a number', encodeJson('42')],
        ['more than one MiB when decompressed', aPayload({ releaseNotes: 'x'.repeat(1_048_576) })],
        ['an unsupported schema', aPayload({ schema: 2 })],
        ['no schema', aPayload({ schema: undefined })],
        ['a non-scalar schema', aPayload({ schema: { toString: 'not callable' } })],
        ['another repository', aPayload({ repository: 'cratis/other' })],
        ['a non-string repository', aPayload({ repository: 42 })],
        ['a non-boolean createRelease', aPayload({ createRelease: 'yes' })],
        ['an invalid version', aPayload({ version: 'not-a-version' })],
        ['a non-canonical version', aPayload({ version: 'v1.2.4' })],
        ['a non-string version', aPayload({ version: 42 })],
        ['an incorrect tag', aPayload({ tag: 'v9.9.9' })],
        ['an invalid tag prefix', aPayload({ tagPrefix: 'release v', tag: 'release v1.2.4' })],
        ['a missing tag prefix', aPayload({ tagPrefix: undefined })],
        ['a prerelease flag inconsistent with the version', aPayload({ prerelease: true })],
        ['a short SHA', aPayload({ targetCommitish: 'abc1234' })],
        ['a branch name', aPayload({ targetCommitish: 'main' })],
        ['an uppercase SHA', aPayload({ targetCommitish: 'A'.repeat(40) })],
        ['a non-string SHA', aPayload({ targetCommitish: 42 })],
        ['non-string release notes', aPayload({ releaseNotes: 42 })],
        ['a missing issue closure list', aPayload({ allowedIssueClosures: undefined })],
        ['a zero issue number', aPayload({ allowedIssueClosures: [0] })],
        ['a string issue number', aPayload({ allowedIssueClosures: ['12'] })],
        ['a negative pull request number', aPayload({ pullRequests: [-12] })],
        ['an unsafe pull request number', aPayload({ pullRequests: [Number.MAX_SAFE_INTEGER + 1] })],
        ['a release with a reason not to release', aPayload({ reason: 'no-label' })]
    ])('should reject %s', (_name, raw) => {
        (() => ReleaseDecisionPayload.decode(raw, 'cratis/release-action')).should.throw(InvalidReleaseDecisionPayload);
    });
});
