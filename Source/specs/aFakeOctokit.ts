import { Octokit } from '@octokit/rest';
import sinon, { SinonStub } from 'sinon';

export type FakeOctokit = {
    octokit: Octokit;
    graphql: SinonStub;
    paginate: SinonStub;
    listReleases: SinonStub;
    getCommit: SinonStub;
    getReleaseByTag: SinonStub;
    createRelease: SinonStub;
    updateRelease: SinonStub;
    getRef: SinonStub;
    createRef: SinonStub;
    getRelease: SinonStub;
    getRepository: SinonStub;
    getContent: SinonStub;
    getTag: SinonStub;
    pullsGet: SinonStub;
    setReleases(releases: unknown[]): void;
    setReleasePages(pages: unknown[][]): void;
    setTags(tags: unknown[]): void;
    setAssociatedPullRequests(pullRequests: unknown[]): void;
};

/**
 * Builds a fake Octokit for a spec - just the handful of endpoints the action calls, each arrangeable. The
 * fully paginated endpoints are opaque markers for their data; the releases endpoint is stubbed page by page.
 */
export const aFakeOctokit = (): FakeOctokit => {
    let releasePages: unknown[][] = [[]];
    const listTags = {};
    const listPullRequestsAssociatedWithCommit = {};

    const store = new Map<object, unknown[]>([
        [listTags, []],
        [listPullRequestsAssociatedWithCommit, []]
    ]);

    const paginate = sinon.stub().callsFake((endpoint: object) => Promise.resolve(store.get(endpoint) ?? []));
    const listReleases = sinon.stub().callsFake(({ page }: { page: number }) => Promise.resolve({
        data: releasePages[page - 1],
        hasNext: page < releasePages.length
    }));
    const iterator = async function* (endpoint: SinonStub, options: object) {
        for (let page = 1; ; page++) {
            const response = await endpoint({ ...options, page });
            yield response;
            if (!response.hasNext) return;
        }
    };

    const getCommit = sinon.stub();
    const getReleaseByTag = sinon.stub();
    const createRelease = sinon.stub().resolves();
    const updateRelease = sinon.stub();
    const pullsGet = sinon.stub();
    const getRef = sinon.stub();
    const createRef = sinon.stub().resolves({ data: {} });
    const getRelease = sinon.stub().callsFake(({ release_id }: { release_id: number }) => {
        const found = releasePages.flat().find(release => (release as { id: number }).id === release_id);
        return found ? Promise.resolve({ data: found }) : Promise.reject(Object.assign(new Error('Not found'), { status: 404 }));
    });
    const getTag = sinon.stub();
    const getRepository = sinon.stub().resolves({ data: { default_branch: 'main' } });
    const getContent = sinon.stub();

    const graphql = sinon.stub();
    const octokit = {
        graphql,
        paginate: Object.assign(paginate, { iterator }),
        repos: { get: getRepository, getContent, getCommit, getReleaseByTag, getRelease, createRelease, updateRelease, listReleases, listTags, listPullRequestsAssociatedWithCommit },
        pulls: { get: pullsGet },
        git: { getRef, getTag, createRef }
    } as unknown as Octokit;

    return {
        octokit,
        graphql,
        paginate,
        listReleases,
        getCommit,
        getReleaseByTag,
        createRelease,
        updateRelease,
        getRef,
        createRef,
        getRelease,
        getRepository,
        getContent,
        getTag,
        pullsGet,
        setReleases: releases => { releasePages = [releases]; },
        setReleasePages: pages => { releasePages = pages; },
        setTags: tags => store.set(listTags, tags),
        setAssociatedPullRequests: pullRequests => store.set(listPullRequestsAssociatedWithCommit, pullRequests)
    };
};
