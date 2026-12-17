// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { Octokit } from '@octokit/rest';
import semver, { SemVer } from 'semver';

import { IActionContext } from './IActionContext';
import { ILogger } from './ILogger';
import { IReleases } from './IReleases';
import { Release } from './Release';
import { ReleasedVersion } from './ReleasedVersion';
import { VersionClaimedByAnotherCommit } from './VersionClaimedByAnotherCommit';
import { WorkflowsDifferFromDefaultBranch } from './WorkflowsDifferFromDefaultBranch';

type ExistingRelease = {
    tag_name: string;
    target_commitish: string;
    draft: boolean;
    prerelease: boolean;
};

type ExistingTag = {
    name: string;
};

const commitSha = /^[0-9a-f]{40}$/i;
const unresolvedTagMessage = (tag: string) => `Could not resolve release tag '${tag}' to a commit.`;

// A fresh instance every time - `SemVer.inc()` mutates in place, so callers must never share one.
const noReleasesYet = () => new SemVer('0.0.0');

export class Releases implements IReleases {

    // Listing the releases pages through every release the repository has ever had, and a single run asks for
    // them more than once - to work out the latest version, and to check whether this commit was already
    // released. Holding the first answer for the lifetime of the run keeps that to one round of pagination.
    private _all: Promise<ExistingRelease[]> | undefined;

    constructor(
        readonly _octokit: Octokit,
        readonly _context: IActionContext,
        readonly _logger: ILogger,
        readonly _tagPrefix: string = 'v') {
    }

    async getLatestReleaseVersion(): Promise<SemVer> {
        try {
            const fromReleases = this.highest(this.releaseVersions(await this.getAll()));
            if (fromReleases) {
                this._logger.info(`Latest released version: ${fromReleases.version}`);
                return fromReleases;
            }

            // Bootstrapping: a repository can have version tags before it has any GitHub releases - a floating
            // `v1` alias, or version tags pushed without a release. Basing the first release on the highest
            // such tag keeps the versioning continuous instead of restarting from 0.0.0.
            const fromTags = this.highest(this.tagVersions(await this.getTags()));
            if (fromTags) {
                this._logger.info(`No releases yet - basing the next version on the latest tag: ${fromTags.version}`);
                return fromTags;
            }

            this._logger.info('The repository has no releases or version tags yet - starting from 0.0.0.');
            return noReleasesYet();
        } catch (ex) {
            this._logger.warn('Could not determine the latest released version - defaulting to 0.0.0.');
            this._logger.warn(ex);
            return noReleasesYet();
        }
    }

    async getLatestReleaseCommit(): Promise<string | undefined> {
        let tag = await this.latestStableReleaseTag();
        if (!tag) tag = await this.latestStableVersionTag();
        if (!tag) return undefined;
        return await this.resolveReleaseTag(tag);
    }

    private async latestStableReleaseTag(): Promise<string | undefined> {
        const releases = (await this.getAll()).filter(release => !release.draft && !release.prerelease);
        const highest = this.highest(this.releaseVersions(releases));
        return highest && releases.find(release => semver.parse(this.stripTagPrefix(release.tag_name))?.version === highest.version)?.tag_name;
    }

    private async latestStableVersionTag(): Promise<string | undefined> {
        const tags = (await this.getTags()).filter(tag => !semver.parse(this.stripTagPrefix(tag.name))?.prerelease.length);
        const version = this.highest(this.tagVersions(tags));
        return version && tags.find(candidate => this.coerceTag(candidate.name)?.version === version.version)?.name;
    }

    private async resolveReleaseTag(tag: string): Promise<string> {
        const { owner, repo } = this._context.repo;
        let object = (await this._octokit.git.getRef({ owner, repo, ref: `tags/${tag}` })).data.object;
        for (let depth = 0; object.type === 'tag' && depth < 16; depth++) {
            object = (await this._octokit.git.getTag({ owner, repo, tag_sha: object.sha })).data.object;
        }
        if (object.type !== 'commit' || !commitSha.test(object.sha)) throw new Error(unresolvedTagMessage(tag));
        return object.sha;
    }

    async targetOf(tag: string): Promise<string | undefined> {
        const { owner, repo } = this._context.repo;

        try {
            const existing = await this._octokit.repos.getReleaseByTag({ owner, repo, tag });
            const commit = await this.commitOf(tag, existing.data.target_commitish);
            if (commit === undefined && !existing.data.draft) throw new Error(unresolvedTagMessage(tag));

            // A draft release may not have a tag yet - all there is to compare is what it records.
            const target = commit ?? existing.data.target_commitish;
            this._logger.info(`A release already exists for tag '${tag}', pointing at '${target}'.`);
            return target;
        } catch (ex) {
            if ((ex as { status?: number }).status === 404) return undefined;
            throw ex;
        }
    }

    /**
     * The commit a release points at. This action always creates releases with a commit, but a release created by
     * hand records the branch it was cut from - `main` - and only its tag says which commit that was.
     */
    private async commitOf(tag: string, targetCommitish: string): Promise<string | undefined> {
        if (commitSha.test(targetCommitish)) return targetCommitish;

        try {
            return await this.resolveReleaseTag(tag);
        } catch (ex) {
            if ((ex as { status?: number }).status === 404) return undefined;
            throw ex;
        }
    }

    async existsForSha(sha: string): Promise<boolean> {
        const releases = await this.getAll();
        const existing = releases.find(release => release.target_commitish === sha) ?? await this.findReleaseByTagCommit(releases, sha);
        if (existing) {
            this._logger.info(`A release already exists for commit '${sha}': ${existing.tag_name}`);
            return true;
        }

        return false;
    }

    private async findReleaseByTagCommit(releases: ExistingRelease[], sha: string): Promise<ExistingRelease | undefined> {
        let unresolved: ExistingRelease | undefined;
        for (const release of releases) {
            const target = await this.commitOf(release.tag_name, release.target_commitish);
            if (target === sha) return release;
            if (target === undefined && !release.draft) unresolved ??= release;
        }
        if (unresolved) throw new Error(unresolvedTagMessage(unresolved.tag_name));
        return undefined;
    }

    async releasedVersionFor(sha: string): Promise<ReleasedVersion | undefined> {
        const tags = await this.publishedTagsFor(sha);
        if (tags === undefined) return undefined;
        if (tags.length > 1) {
            this._logger.warn(`More than one published release targets commit '${sha}': ${tags.join(', ')}`);
        }
        if (tags.length !== 1) return undefined;

        const [tag] = tags;
        const version = this.stripTagPrefix(tag);
        const parsed = semver.parse(version);
        if (parsed?.version !== version) return undefined;
        if (parsed.prerelease.length > 0) return undefined;
        return { tag, version };
    }

    private async publishedTagsFor(sha: string): Promise<string[] | undefined> {
        const tags: string[] = [];
        for (const release of await this.getAll()) {
            if (release.draft || release.prerelease) continue;
            const target = await this.commitOf(release.tag_name, release.target_commitish);
            if (target === undefined) {
                this._logger.warn(unresolvedTagMessage(release.tag_name));
                return undefined;
            }
            if (target === sha) tags.push(release.tag_name);
        }
        return tags;
    }

    async create(release: Release): Promise<void> {
        const { owner, repo } = this._context.repo;

        try {
            await this._octokit.repos.createRelease({
                owner,
                repo,
                tag_name: release.tag,
                name: release.name,
                body: release.notes,
                generate_release_notes: release.generateNotes,
                prerelease: release.isPrerelease,
                target_commitish: release.targetCommitish
            });
        } catch (ex) {
            const status = (ex as { status?: number }).status;
            if (status === 403) await this.explainForbidden(release, ex);
            if (status !== 422) throw ex;
            await this.reconcileWithExisting(release, ex);
        }
    }

    /**
     * Always throws. A 403 on creating the release is most often the token being unable to create a tag on a
     * commit whose workflows differ from the default branch's - which only a comparison can tell from any other
     * refusal. Any other 403, and a comparison that itself fails, keep the original error.
     */
    private async explainForbidden(release: Release, rejection: unknown): Promise<never> {
        let defaultBranch: string;
        let differ: boolean;

        try {
            const { owner, repo } = this._context.repo;
            defaultBranch = (await this._octokit.repos.get({ owner, repo })).data.default_branch;
            const [atCommit, atDefaultBranch] = await Promise.all([
                this.workflowsTreeAt(release.targetCommitish),
                this.workflowsTreeAt(defaultBranch)
            ]);
            differ = atCommit !== atDefaultBranch;
        } catch (ex) {
            this._logger.warn('Could not compare the workflows of the commit with the default branch.');
            this._logger.warn(ex);
            throw rejection;
        }

        if (differ) throw new WorkflowsDifferFromDefaultBranch(release.targetCommitish, defaultBranch, rejection);
        throw rejection;
    }

    /**
     * The tree SHA of `.github/workflows` at a ref, or undefined when the ref has no such directory.
     */
    private async workflowsTreeAt(ref: string): Promise<string | undefined> {
        const { owner, repo } = this._context.repo;

        try {
            const github = await this._octokit.repos.getContent({ owner, repo, path: '.github', ref });
            const entries = Array.isArray(github.data) ? github.data : [];
            return entries.find(entry => entry.name === 'workflows' && entry.type === 'dir')?.sha;
        } catch (ex) {
            if ((ex as { status?: number }).status === 404) return undefined;
            throw ex;
        }
    }

    /**
     * GitHub answers 422 when a release for the tag already exists - which the pre-flight checks only miss when a
     * concurrent run created it in between. The answer alone cannot say whose release that is: the same commit's
     * means a parallel job already did this work, while another commit's means this run lost the version and must
     * not carry on as though it had won. Reading the release back tells the two apart.
     */
    private async reconcileWithExisting(release: Release, rejection: unknown): Promise<void> {
        const existingTarget = await this.targetOf(release.tag);

        // No release for the tag after all, so the 422 was about something else in the request.
        if (existingTarget === undefined) throw rejection;

        if (existingTarget !== release.targetCommitish) {
            throw new VersionClaimedByAnotherCommit(release.tag, existingTarget, release.targetCommitish);
        }

        this._logger.warn(`A release for '${release.tag}' already exists for this commit - skipping.`);
    }

    // Drafts have no tag in the repository yet, and this action never publishes prereleases, so neither can be
    // the basis for the next release version.
    private releaseVersions(releases: ExistingRelease[]): SemVer[] {
        return releases
            .filter(release => !release.draft && !release.prerelease)
            .map(release => semver.parse(this.stripTagPrefix(release.tag_name)))
            .filter((version): version is SemVer => version !== null && version.prerelease.length === 0);
    }

    private tagVersions(tags: ExistingTag[]): SemVer[] {
        return tags
            .map(tag => this.coerceTag(tag.name))
            .filter((version): version is SemVer => version !== null);
    }

    private highest(versions: SemVer[]): SemVer | undefined {
        return [...versions].sort(semver.rcompare)[0];
    }

    // Coerces a version-looking tag (`v1`, `v1.2`, `v1.2.3`) into a version. Tags that do not start with a
    // number once the prefix is removed are ignored, so a `latest` or `release-candidate` tag is never
    // mistaken for a version.
    private coerceTag(tag: string): SemVer | null {
        const stripped = this.stripTagPrefix(tag);
        return /^\d/.test(stripped) ? semver.coerce(stripped) : null;
    }

    private stripTagPrefix(tag: string): string {
        return tag.toLowerCase().startsWith(this._tagPrefix.toLowerCase())
            ? tag.substring(this._tagPrefix.length)
            : tag;
    }

    private getAll(): Promise<ExistingRelease[]> {
        this._all ??= this.listAll();
        return this._all;
    }

    private async listAll(): Promise<ExistingRelease[]> {
        return this.list<ExistingRelease>(this._octokit.repos.listReleases);
    }

    private async getTags(): Promise<ExistingTag[]> {
        return this.list<ExistingTag>(this._octokit.repos.listTags);
    }

    private async list<T>(endpoint: Octokit['repos']['listReleases'] | Octokit['repos']['listTags']): Promise<T[]> {
        const items = await this._octokit.paginate(endpoint, {
            owner: this._context.repo.owner,
            repo: this._context.repo.repo,
            per_page: 100
        });
        return items as unknown as T[];
    }
}
