// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, describe, it } from 'vitest';

import { Releases } from '../../Releases';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { aFakeOctokit } from '../../specs/aFakeOctokit';
import { anActionContext } from '../../specs/anActionContext';

describe.each(['a missing tag', 'a tree', 'more than sixteen annotated tags'])(
    'when finding what a branch-backed release points at with %s', tagTarget => {
        let failure: unknown;

        beforeEach(async () => {
            const fake = aFakeOctokit();
            fake.getReleaseByTag.resolves({ data: { tag_name: 'v1.2.4', target_commitish: 'main', draft: false } });
            const tagObject = { type: 'tag', sha: 'dddddddddddddddddddddddddddddddddddddddd' };
            switch (tagTarget) {
                case 'a missing tag':
                    fake.getRef.rejects({ status: 404 });
                    break;
                case 'a tree':
                    fake.getRef.resolves({ data: { object: { ...tagObject, type: 'tree' } } });
                    break;
                default:
                    fake.getRef.resolves({ data: { object: tagObject } });
                    for (let depth = 0; depth < 16; depth++) {
                        const sha = (depth + 1).toString(16).padStart(40, '0');
                        fake.getTag.onCall(depth).resolves({ data: { object: { type: 'tag', sha } } });
                    }
                    fake.getTag.resolves({ data: { object: { type: 'commit', sha: 'cccccccccccccccccccccccccccccccccccccccc' } } });
                    break;
            }

            const releases = new Releases(fake.octokit, anActionContext(), new RecordingLogger());
            failure = await releases.targetOf('v1.2.4').then(() => undefined, (error: unknown) => error);
        });

        it('should fail rather than report a non-commit target', () => {
            (failure instanceof Error).should.be.true;
        });
    });
