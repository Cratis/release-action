import { beforeEach, describe, it } from 'vitest';

import { Releases } from '../Releases';
import { RecordingLogger } from '../specs/RecordingLogger';
import { FakeOctokit, aFakeOctokit } from '../specs/aFakeOctokit';
import { anActionContext } from '../specs/anActionContext';

const sha = 'abcabcabcabcabcabcabcabcabcabcabcabcabca';
let fake: FakeOctokit;
let releases: Releases;

beforeEach(() => {
    fake = aFakeOctokit();
    releases = new Releases(fake.octokit, anActionContext(), new RecordingLogger());
});

const failure = async (): Promise<unknown> => {
    try { await releases.tagTargetOf('v1.2.4'); } catch (error) { return error; }
    return undefined;
};

// A missing tag ref is a free version, not an error.
describe('when finding what a missing tag points at', () => {
    it('should find nothing', async () => {
        fake.getRef.rejects({ status: 404 });
        ((await releases.tagTargetOf('v1.2.4')) === undefined).should.be.true;
    });
});

// The tag exists but cannot be followed to a commit, so whether the version is free is unknown.
describe('when finding what an annotated tag whose object is missing points at', () => {
    it('should propagate the missing-object failure', async () => {
        const error = { status: 404 };
        fake.getRef.resolves({ data: { object: { type: 'tag', sha: 'annotation' } } });
        fake.getTag.callsFake(() => Promise.reject(error));
        (await failure() === error).should.be.true;
    });
});

describe('when finding what a tag points at after an earlier lookup failed', () => {
    it('should look the tag up again', async () => {
        fake.getRef.onFirstCall().rejects({ status: 500 });
        fake.getRef.onSecondCall().resolves({ data: { object: { type: 'commit', sha } } });
        await failure();
        String(await releases.tagTargetOf('v1.2.4')).should.equal(sha);
    });
});

// An earlier missing ref says nothing about a later lookup that failed for another reason.
describe('when finding what a tag points at fails after an earlier lookup found it missing', () => {
    it('should propagate the later failure', async () => {
        const error = { status: 500 };
        fake.getRef.onFirstCall().rejects({ status: 404 });
        fake.getRef.onSecondCall().callsFake(() => Promise.reject(error));
        ((await releases.tagTargetOf('v1.2.4')) === undefined).should.be.true;
        (await failure() === error).should.be.true;
    });
});
