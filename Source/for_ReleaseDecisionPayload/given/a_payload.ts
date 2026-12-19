import { gzipSync } from 'node:zlib';

export const encodeJson = (json: string): string => gzipSync(Buffer.from(json, 'utf8')).toString('base64');

export const aPayload = (overrides: Record<string, unknown> = {}): string => encodeJson(JSON.stringify({
    schema: 1,
    repository: 'cratis/release-action',
    createRelease: true,
    reason: 'release',
    version: '1.2.4',
    tag: 'v1.2.4',
    tagPrefix: 'v',
    prerelease: false,
    targetCommitish: 'a'.repeat(40),
    releaseNotes: 'The release notes',
    allowedIssueClosures: [],
    ...overrides
}));
