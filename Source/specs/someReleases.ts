import { SemVer } from 'semver';
import sinon, { SinonStub } from 'sinon';

import { IReleases } from '../IReleases';

export type StubbedReleases = IReleases & {
    getLatestReleaseVersion: SinonStub;
    targetOf: SinonStub;
    tagTargetOf: SinonStub;
    notesOf: SinonStub;
    draftsFor: SinonStub;
    releaseById: SinonStub;
    publishDraft: SinonStub;
    existsForSha: SinonStub;
    releasedVersionFor: SinonStub;
    create: SinonStub;
};

/**
 * Builds stubbed releases for a spec, with nothing released yet for the given version.
 */
export const someReleases = (latestReleaseVersion: SemVer = new SemVer('1.2.3')): StubbedReleases => ({
    getLatestReleaseVersion: sinon.stub().resolves(latestReleaseVersion),
    targetOf: sinon.stub().resolves(undefined),
    tagTargetOf: sinon.stub().resolves(undefined),
    notesOf: sinon.stub().resolves(undefined),
    draftsFor: sinon.stub().resolves([]),
    releaseById: sinon.stub().resolves(undefined),
    publishDraft: sinon.stub().resolves(''),
    existsForSha: sinon.stub().resolves(false),
    releasedVersionFor: sinon.stub().resolves(undefined),
    create: sinon.stub().resolves(undefined)
});
