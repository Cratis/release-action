import { gunzipSync, gzipSync } from 'node:zlib';
import semver from 'semver';

import { InvalidReleaseDecisionPayload } from './InvalidReleaseDecisionPayload';
import { ReleaseDecision, nothingToRelease } from './ReleaseDecision';
import { NotReleasedReason } from './ReleaseReason';

const schemaVersion = 1;
const encodedSizeLimit = 100_000;
const validTagPrefix = /^[A-Za-z0-9._/-]*$/;

const isIssueOrPullRequestList = (value: unknown): value is number[] =>
    Array.isArray(value) && value.every(number => Number.isSafeInteger(number) && number > 0);

/** The versioned hand-off between the main action and the finalize action. */
export class ReleaseDecisionPayload {

    static encode(decision: ReleaseDecision, { repository, tagPrefix }: { repository: string; tagPrefix: string }): string {
        // Finalize refuses such a prefix; refusing it here fails the decide job before anything is published.
        if (decision.shouldCreateRelease && !validTagPrefix.test(tagPrefix)) {
            throw new Error(`The tag-prefix '${tagPrefix}' cannot be used with defer-release: only letters, digits, '.', '_', '/' and '-' are allowed.`);
        }
        const payload = {
            schema: schemaVersion,
            repository,
            createRelease: decision.shouldCreateRelease,
            reason: decision.reason,
            version: decision.version,
            tag: decision.tag,
            tagPrefix,
            prerelease: decision.isPrerelease,
            targetCommitish: decision.targetCommitish,
            releaseNotes: decision.releaseNotes,
            allowedIssueClosures: decision.allowedIssueClosures ?? [],
            pullRequests: decision.pullRequests
        };
        const encoded = gzipSync(Buffer.from(JSON.stringify(payload), 'utf8')).toString('base64');
        if (encoded.length > encodedSizeLimit) {
            throw new Error(`The release-decision is ${encoded.length} characters; the limit is ${encodedSizeLimit}.`);
        }
        return encoded;
    }

    static decode(raw: string, repository: string): ReleaseDecision {
        const payload = this.readPayload(raw);
        if (payload.schema !== schemaVersion) {
            const schema = typeof payload.schema === 'object' && payload.schema !== null ? 'object' : String(payload.schema);
            throw new InvalidReleaseDecisionPayload(`unsupported schema '${schema}'; this finalize action reads schema 1 - use the same release-action ref for decide and finalize`);
        }
        if (typeof payload.repository !== 'string' || payload.repository.toLowerCase() !== repository.toLowerCase()) {
            throw new InvalidReleaseDecisionPayload('repository mismatch');
        }
        if (typeof payload.createRelease !== 'boolean') throw new InvalidReleaseDecisionPayload('createRelease must be a boolean');
        if (!payload.createRelease) {
            return nothingToRelease(typeof payload.reason === 'string' ? payload.reason as NotReleasedReason : 'error');
        }
        return this.releaseFrom(payload);
    }

    private static readPayload(raw: string): Record<string, unknown> {
        if (raw.trim() === '') throw new InvalidReleaseDecisionPayload('missing');

        let payload: unknown;
        try {
            const json = gunzipSync(Buffer.from(raw, 'base64'), { maxOutputLength: 1_048_576 });
            payload = JSON.parse(json.toString('utf8'));
        } catch {
            throw new InvalidReleaseDecisionPayload('not a release decision payload');
        }
        if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
            throw new InvalidReleaseDecisionPayload('not a release decision payload');
        }
        return payload as Record<string, unknown>;
    }

    private static releaseFrom(payload: Record<string, unknown>): ReleaseDecision {
        const { reason, version, tag, tagPrefix, prerelease, targetCommitish, releaseNotes, allowedIssueClosures, pullRequests } = payload;
        if (reason !== 'release' && reason !== 'prerelease') throw new InvalidReleaseDecisionPayload('reason must be release or prerelease');
        if (typeof version !== 'string' || semver.valid(version) !== version) {
            throw new InvalidReleaseDecisionPayload('version must be canonical semver');
        }
        if (typeof tagPrefix !== 'string' || !validTagPrefix.test(tagPrefix)) {
            throw new InvalidReleaseDecisionPayload('invalid tagPrefix');
        }
        if (tag !== tagPrefix + version) throw new InvalidReleaseDecisionPayload('tag must equal tagPrefix + version');
        if (prerelease !== (semver.prerelease(version) !== null)) {
            throw new InvalidReleaseDecisionPayload('prerelease does not match the version');
        }
        if (typeof targetCommitish !== 'string' || !/^([0-9a-f]{40}|[0-9a-f]{64})$/.test(targetCommitish)) {
            throw new InvalidReleaseDecisionPayload('targetCommitish must be a full lowercase commit SHA');
        }
        if (typeof releaseNotes !== 'string') throw new InvalidReleaseDecisionPayload('releaseNotes must be a string');
        if (!isIssueOrPullRequestList(allowedIssueClosures)) {
            throw new InvalidReleaseDecisionPayload('allowedIssueClosures must be an array of positive safe integers');
        }
        if (pullRequests !== undefined && !isIssueOrPullRequestList(pullRequests)) {
            throw new InvalidReleaseDecisionPayload('pullRequests must be an array of positive safe integers');
        }

        return {
            shouldPublish: true,
            shouldCreateRelease: true,
            version,
            tag,
            isPrerelease: prerelease,
            isIsolatedForPullRequest: false,
            targetCommitish,
            releaseNotes,
            allowedIssueClosures,
            ...(pullRequests === undefined ? {} : { pullRequests }),
            previousVersion: '',
            reason
        };
    }
}
