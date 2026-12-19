import { describe, it } from 'vitest';

import { Releases } from '../../Releases';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { aFakeOctokit } from '../../specs/aFakeOctokit';
import { anActionContext } from '../../specs/anActionContext';

const published = (tag: string, overrides: { draft?: boolean; prerelease?: boolean } = {}) =>
    ({ tag_name: tag, target_commitish: 'main', draft: false, prerelease: false, ...overrides });

// GitHub marks a newly published release as the latest unless told otherwise, so a release cut after a higher
// version - a stale finalize re-run or a maintenance release - must not take the marker from it.
describe('when creating a release and deciding whether it becomes the latest release', () => {
    it.each([
        ['older than a published release', 'v1.2.4', false, [published('v1.3.0')], 'false'],
        ['newer than every published release', 'v1.2.4', false, [published('v1.2.3')], undefined],
        ['the first release', 'v1.2.4', false, [], undefined],
        ['older than only a draft or a prerelease', 'v1.2.4', false, [published('v1.3.0', { draft: true }), published('v2.0.0-beta.1', { prerelease: true })], undefined],
        ['a prerelease older than a published release', 'v1.2.4-beta.1', true, [published('v1.3.0')], undefined]
    ])('should leave make_latest as GitHub decides unless it is %s', async (_, tag, isPrerelease, existing, expected) => {
        const fake = aFakeOctokit();
        fake.setReleases(existing);

        await new Releases(fake.octokit, anActionContext(), new RecordingLogger()).create({
            tag,
            name: `Release ${tag}`,
            notes: 'The notes',
            generateNotes: false,
            isPrerelease,
            targetCommitish: 'abcabcabcabcabcabcabcabcabcabcabcabcabca'
        });

        const request = fake.createRelease.firstCall.args[0] as { make_latest?: string };
        (request.make_latest === expected).should.be.true;
    });

    it('should compare tags with a custom prefix', async () => {
        const fake = aFakeOctokit();
        fake.setReleases([published('release-1.3.0')]);

        await new Releases(fake.octokit, anActionContext(), new RecordingLogger(), 'release-').create({
            tag: 'release-1.2.4',
            name: 'Release release-1.2.4',
            notes: 'The notes',
            generateNotes: false,
            isPrerelease: false,
            targetCommitish: 'abcabcabcabcabcabcabcabcabcabcabcabcabca'
        });

        fake.createRelease.firstCall.args[0].make_latest.should.equal('false');
    });

    it('should still create the release with GitHub\'s default when the published releases cannot be listed', async () => {
        const fake = aFakeOctokit();
        fake.listReleases.rejects(new Error('nope'));

        await new Releases(fake.octokit, anActionContext(), new RecordingLogger()).create({
            tag: 'v1.2.4',
            name: 'Release v1.2.4',
            notes: 'The notes',
            generateNotes: false,
            isPrerelease: false,
            targetCommitish: 'abcabcabcabcabcabcabcabcabcabcabcabcabca'
        });

        fake.createRelease.calledOnce.should.be.true;
        (fake.createRelease.firstCall.args[0].make_latest === undefined).should.be.true;
    });
});
