import { Octokit } from '@octokit/rest';
import sinon from 'sinon';

import { Issues } from '../../Issues';
import { RecordingLogger } from '../../specs/RecordingLogger';
import { anActionContext } from '../../specs/anActionContext';

export const comment = 'Closed by release **v1.2.4**.';

export const anOpenIssue = (commentPages: { body?: string }[][] = [[]]) => {
    const get = sinon.stub().resolves({ data: { state: 'open' } });
    const createComment = sinon.stub().resolves();
    const update = sinon.stub().resolves();
    const listComments = {};
    const iterator = sinon.stub().callsFake(async function* () {
        for (const data of commentPages) yield { data };
    });

    const octokit = {
        paginate: { iterator },
        rest: { issues: { get, createComment, update, listComments } }
    } as unknown as Octokit;

    return { issues: new Issues(octokit, anActionContext(), new RecordingLogger()), get, createComment, update, iterator };
};
