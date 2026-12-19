import { beforeEach, describe, it } from 'vitest';

import { Releases } from '../Releases';
import { RecordingLogger } from '../specs/RecordingLogger';
import { FakeOctokit, aFakeOctokit } from '../specs/aFakeOctokit';
import { anActionContext } from '../specs/anActionContext';

// A missing tag ref is a free version, not an error.
describe('when finding what a missing tag points at', () => {
    let result: string | undefined;

    beforeEach(async () => {
        const fake: FakeOctokit = aFakeOctokit();
        fake.getRef.rejects({ status: 404 });

        const releases = new Releases(fake.octokit, anActionContext(), new RecordingLogger());
        result = await releases.tagTargetOf('v1.2.4');
    });

    it('should find nothing', () => {
        (result === undefined).should.be.true;
    });
});
