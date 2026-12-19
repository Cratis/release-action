import { beforeEach, describe, it } from 'vitest';

import { Releases } from '../Releases';
import { RecordingLogger } from '../specs/RecordingLogger';
import { FakeOctokit, aFakeOctokit } from '../specs/aFakeOctokit';
import { anActionContext } from '../specs/anActionContext';

let fake: FakeOctokit;
let releases: Releases;

beforeEach(() => {
    fake = aFakeOctokit();
    releases = new Releases(fake.octokit, anActionContext(), new RecordingLogger());
});

describe.each([
    ['with notes', { data: { body: '- Fixed (#12)' } }, '- Fixed (#12)'],
    ['without a body', { data: { body: null } }, '']
])('when reading the notes of a release %s', (_, response, notes) => {
    it('should return the published notes', async () => {
        fake.getReleaseByTag.resolves(response);
        String(await releases.notesOf('v1.2.4')).should.equal(notes);
    });
});

describe('when reading the notes of a release that does not exist', () => {
    it('should find nothing', async () => {
        fake.getReleaseByTag.rejects({ status: 404 });
        ((await releases.notesOf('v1.2.4')) === undefined).should.be.true;
    });
});

describe('when reading the notes of a release fails', () => {
    it('should propagate the failure', async () => {
        const error = { status: 500 };
        fake.getReleaseByTag.callsFake(() => Promise.reject(error));
        let failure: unknown;
        try { await releases.notesOf('v1.2.4'); } catch (caught) { failure = caught; }
        (failure === error).should.be.true;
    });
});
