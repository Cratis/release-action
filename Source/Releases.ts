// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { Octokit } from '@octokit/rest';
import semver, { SemVer } from 'semver';

import { IActionContext } from './IActionContext';
import { ILogger } from './ILogger';
import { IReleases } from './IReleases';
import { Release } from './Release';
import { ReleaseDraft } from './ReleaseDraft';
import { ReleasedVersion } from './ReleasedVersion';
import { ReleaseSummary } from './ReleaseSummary';
import { VersionClaimedByAnotherCommit } from './VersionClaimedByAnotherCommit';
import { WorkflowsDifferFromDefaultBranch } from './WorkflowsDifferFromDefaultBranch';

type ExistingRelease = {
    id: number;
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
const releaseLabel = (release: ExistingRelease) => `release tag '${release.tag_name}' (ID ${release.id})`;

class NonCommitReleaseTag extends Error {
    constructor(tag: string, readonly objectType: 'blob' | 'tree') {
        super(unresolvedTagMessage(tag));
    }
}

// A fresh instance every time - `SemVer.inc()` mutates in place, so callers must never share one.
const noReleasesYet = () => new SemVer('0.0.0');

export class Releases implements IReleases {

    // Replay fetched pages for later checks without running the rest of the listing when a match is found.
    private readonly _releasePages = this.listReleasePages();
    private readonly _releasePageRequests: Promise<IteratorResult<ExistingRelease[], void>>[] = [];
    private readonly _tagCommits = new Map<string, Promise<string>>();
    private readonly _missingTagRefs = new Set<string>();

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

    private resolveReleaseTag(tag: string): Promise<string> {
        const cached = this._tagCommits.get(tag);
        if (cached) return cached;
        const lookup = this.lookupTagCommit(tag);
        this._tagCommits.set(tag, lookup);
        return lookup;
    }

    private async lookupTagCommit(tag: string): Promise<string> {
        return this.commitFrom(tag, await this.peelTag(tag));
    }

    private commitFrom(tag: string, { sha, type }: { sha: string, type: string }): string {
        if (!commitSha.test(sha)) throw new Error(unresolvedTagMessage(tag));
        if (type === 'blob' || type === 'tree') throw new NonCommitReleaseTag(tag, type);
        if (type !== 'commit') throw new Error(unresolvedTagMessage(tag));
        return sha;
    }

    private async peelTag(tag: string) {
        const ref = await this.getTagRef(tag).catch((cause: unknown) => {
            // A missing ref retires the tag for duplicate checks; a missing annotated object does not.
            if ((cause as { status?: number })?.status === 404) this._missingTagRefs.add(tag);
            throw cause;
        });
        return this.peel(ref.data.object);
    }

    private getTagRef(tag: string) {
        const { owner, repo } = this._context.repo;
        return this._octokit.git.getRef({ owner, repo, ref: `tags/${tag}` });
    }

    private async peel(object: { sha: string, type: string }) {
        const { owner, repo } = this._context.repo;
        for (let depth = 0; object.type === 'tag' && depth < 16; depth++) {
            object = (await this._octokit.git.getTag({ owner, repo, tag_sha: object.sha })).data.object;
        }
        return object;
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
     * Looked up fresh and kept apart from the shared tag cache: whether a version is free must rest on this
     * lookup alone. Only this lookup's tag ref being missing means the tag is free; a missing annotated tag
     * object, or any other failure, is a tag that cannot be ruled out.
     */
    async tagTargetOf(tag: string): Promise<string | undefined> {
        let ref: Awaited<ReturnType<Releases['getTagRef']>>;
        try {
            ref = await this.getTagRef(tag);
        } catch (ex) {
            if ((ex as { status?: number })?.status === 404) return undefined;
            throw ex;
        }
        return this.commitFrom(tag, await this.peel(ref.data.object));
    }

    async notesOf(tag: string): Promise<string | undefined> {
        const { owner, repo } = this._context.repo;

        try {
            const existing = await this._octokit.repos.getReleaseByTag({ owner, repo, tag });
            return existing.data.body ?? '';
        } catch (ex) {
            if ((ex as { status?: number }).status === 404) return undefined;
            throw ex;
        }
    }

    /**
     * The commit a release points at. This action always creates releases with a commit, but a release created by
     * hand records the branch it was cut from - `main` - and only its tag says which commit that was.
     */
    private async commitOf(tag: string, targetCommitish: string, byTag = false): Promise<string | undefined> {
        if (!byTag && commitSha.test(targetCommitish)) return targetCommitish;

        try {
            return await this.resolveReleaseTag(tag);
        } catch (ex) {
            if ((ex as { status?: number }).status === 404) return undefined;
            throw ex;
        }
    }

    async draftsFor(tag: string): Promise<ReleaseDraft[]> {
        // The get-release-by-tag endpoint only returns published releases.
        const drafts: ReleaseDraft[] = [];
        for await (const release of this.listedReleases()) {
            if (release.draft && release.tag_name === tag) {
                drafts.push({ id: release.id, tag, targetCommitish: release.target_commitish });
            }
        }
        return drafts;
    }

    async releaseById(id: number): Promise<ReleaseSummary | undefined> {
        const { owner, repo } = this._context.repo;

        try {
            const { data } = await this._octokit.repos.getRelease({ owner, repo, release_id: id });
            return { id: data.id, tag: data.tag_name, targetCommitish: data.target_commitish, draft: data.draft };
        } catch (ex) {
            if ((ex as { status?: number }).status === 404) return undefined;
            throw ex;
        }
    }

    async existsForSha(sha: string, publishedOnly = false, byTag = false, excludedId?: number): Promise<boolean> {
        const isCandidate = (release: ExistingRelease) =>
            (!publishedOnly || !release.draft) && (excludedId === undefined || release.id !== excludedId);
        const existing = await this.findReleaseForSha(sha, byTag, isCandidate);
        if (!existing) return false;
        this._logger.info(`A release already exists for commit '${sha}': ${existing.tag_name}`);
        return true;
    }

    private async findReleaseForSha(sha: string, byTag: boolean, isCandidate: (release: ExistingRelease) => boolean): Promise<ExistingRelease | undefined> {
        // Defer resolution failures until no match is found: an unresolved release cannot be ruled out.
        const normalizedSha = sha.toLowerCase();
        let unresolved: Error | undefined;
        for await (const release of this.listedReleases()) {
            if (!isCandidate(release)) continue;
            try {
                const target = await this.targetForDuplicateCheck(release, byTag);
                if (target?.toLowerCase() === normalizedSha) return release;
            } catch (cause) {
                unresolved ??= new Error(`Could not resolve ${releaseLabel(release)} to a commit. Its target '${release.target_commitish}' could already point at '${sha}'.`, { cause });
            }
        }
        if (unresolved) throw unresolved;
        return undefined;
    }

    private async targetForDuplicateCheck(release: ExistingRelease, byTag: boolean): Promise<string | undefined> {
        try {
            const target = await this.commitOf(release.tag_name, release.target_commitish, byTag);
            if (target !== undefined) return target;
            if (byTag || !release.draft) return this.targetWithoutReleaseTag(release);
            return undefined;
        } catch (cause) {
            if (!(cause instanceof NonCommitReleaseTag)) throw cause;
            this._logger.warn(`Skipping ${releaseLabel(release)}: its tag points to a Git ${cause.objectType}, not a commit.`);
            return undefined;
        }
    }

    private async targetWithoutReleaseTag(release: ExistingRelease): Promise<string | undefined> {
        // Only a missing ref permits fallback, not a missing object behind an existing annotated tag.
        if (!this._missingTagRefs.has(release.tag_name)) throw new Error(unresolvedTagMessage(release.tag_name));
        if (release.draft) return this.resolveDraftTarget(release.target_commitish);
        this._logger.warn(`Skipping ${releaseLabel(release)}: its tag no longer exists, so it cannot point at this commit.`);
        return undefined;
    }

    private async resolveDraftTarget(target: string): Promise<string> {
        if (commitSha.test(target)) return target;

        const { owner, repo } = this._context.repo;
        const { data } = await this._octokit.repos.getCommit({ owner, repo, ref: target });
        if (!commitSha.test(data.sha)) throw new Error(`Could not resolve target '${target}' to a commit.`);
        return data.sha;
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

    async create(release: Release): Promise<number | undefined> {
        const { owner, repo } = this._context.repo;
        if (release.draft) await this.ensureTagMatches(release);
        const makeLatest = release.draft ? undefined : await this.makeLatestFor(release);

        try {
            const response = await this._octokit.repos.createRelease({
                owner,
                repo,
                tag_name: release.tag,
                name: release.name,
                body: release.notes,
                generate_release_notes: release.generateNotes,
                prerelease: release.isPrerelease,
                target_commitish: release.targetCommitish,
                ...(release.draft ? { draft: true } : {}),
                ...(makeLatest ? { make_latest: makeLatest } : {})
            }) as { data?: { id?: number } } | undefined;
            return response?.data?.id;
        } catch (ex) {
            await this.handleCreationFailure(release, ex);
            return undefined;
        }
    }

    private async handleCreationFailure(release: Release, rejection: unknown): Promise<void> {
        const status = (rejection as { status?: number }).status;
        if (status === 403) await this.explainForbidden(release.targetCommitish, rejection);
        if (status !== 422 || release.draft) throw rejection;
        await this.reconcileWithExisting(release, rejection);
    }

    async publishDraft(draft: ReleaseDraft, isPrerelease: boolean): Promise<string> {
        const { owner, repo } = this._context.repo;
        const makeLatest = await this.makeLatestFor({ tag: draft.tag, isPrerelease }, 'publishing');

        // Checked before claiming the tag so a mismatch writes nothing, and again right before publishing.
        await this.ensureStillDraft(draft);
        await this.claimTag(draft);
        await this.ensureStillDraft(draft);

        let body: string;
        try {
            const { data } = await this._octokit.repos.updateRelease({
                owner,
                repo,
                release_id: draft.id,
                draft: false,
                prerelease: isPrerelease,
                ...(makeLatest ? { make_latest: makeLatest } : {})
            });
            Releases.ensurePublishedAsDecided(draft, data);
            body = data.body ?? '';
        } catch (ex) {
            if ((ex as { status?: number }).status === 403) await this.explainForbidden(draft.targetCommitish, ex);
            throw ex;
        }

        await this.ensurePublishedTagMatches(draft);
        return body;
    }

    /** Publishing changes nothing about the tag or target, so the release must still be the draft that was verified. */
    private async ensureStillDraft(draft: ReleaseDraft): Promise<void> {
        const current = await this.releaseById(draft.id);
        if (!current) throw new Error(`Release ${draft.id} was not found when about to publish it - not publishing '${draft.tag}'.`);
        if (!current.draft) throw new Error(`Release ${draft.id} is no longer a draft - not publishing '${draft.tag}'.`);
        if (current.tag !== draft.tag) throw new Error(`Release ${draft.id} is for tag '${current.tag}', not the decided tag '${draft.tag}' - not publishing it.`);
        if (current.targetCommitish.toLowerCase() !== draft.targetCommitish.toLowerCase()) {
            throw new VersionClaimedByAnotherCommit(draft.tag, current.targetCommitish, draft.targetCommitish);
        }
    }

    /** The publish response must describe the decided release; each mismatch says what is known about the release. */
    private static ensurePublishedAsDecided(draft: ReleaseDraft, data: { id: number; tag_name: string; draft: boolean }): void {
        if (data.id !== draft.id) {
            throw new Error(`Publishing release ${draft.id} for '${draft.tag}' returned another release (${data.id}, tag '${data.tag_name}', draft: ${data.draft}). Whether release ${draft.id} is now PUBLIC is unknown, so it needs manual attention.`);
        }
        if (data.draft !== false) {
            throw new Error(`Publishing release ${draft.id} for '${draft.tag}' returned it still as a draft, so it was not published and needs manual attention.`);
        }
        if (data.tag_name !== draft.tag) {
            throw new Error(`Release ${draft.id} is now PUBLIC under tag '${data.tag_name}' instead of the decided '${draft.tag}', so it needs manual attention.`);
        }
    }

    /** Publishing used whatever the tag was by then. Success is only reported once the ref is read back. */
    private async ensurePublishedTagMatches(draft: ReleaseDraft): Promise<void> {
        let tagged: string | undefined;
        try {
            tagged = await this.tagTargetOf(draft.tag);
        } catch (ex) {
            throw new Error(`Release ${draft.id} is now PUBLIC with tag '${draft.tag}', but the tag could not be read back to confirm it points at the decided ${draft.targetCommitish}, so it needs manual attention: ${(ex as Error).message}`, { cause: ex });
        }
        if (tagged === undefined) {
            throw new Error(`Release ${draft.id} is now PUBLIC, but its tag '${draft.tag}' does not exist, so it needs manual attention.`);
        }
        if (tagged.toLowerCase() !== draft.targetCommitish.toLowerCase()) {
            throw new Error(`Release ${draft.id} is now PUBLIC with tag '${draft.tag}' at ${tagged}, not the decided ${draft.targetCommitish}, so it needs manual attention.`, { cause: new VersionClaimedByAnotherCommit(draft.tag, tagged, draft.targetCommitish) });
        }
    }

    /**
     * Creates the tag ref at the decided commit without force, so a tag created by someone else in between
     * checking and publishing cannot win over `target_commitish`. A ref that already exists is accepted only
     * when it resolves, peeled to its commit, to the decided commit.
     */
    private async claimTag({ tag, targetCommitish }: Pick<Release, 'tag' | 'targetCommitish'>): Promise<void> {
        const { owner, repo } = this._context.repo;

        try {
            await this._octokit.git.createRef({ owner, repo, ref: `refs/tags/${tag}`, sha: targetCommitish });
            return;
        } catch (ex) {
            const status = (ex as { status?: number }).status;
            if (status === 403) await this.explainForbidden(targetCommitish, ex);
            if (status !== 422 || !Releases.isReferenceAlreadyExists(ex)) throw ex;
        }

        await this.ensureTagMatches({ tag, targetCommitish }, true);
    }

    /**
     * A 422 can be refused for many reasons; only GitHub's exact 'Reference already exists' conflict means the tag
     * is there. Octokit may append the documentation URL to the error message; nothing else is accepted.
     */
    private static isReferenceAlreadyExists(ex: unknown): boolean {
        const { message, response } = ex as { message?: string; response?: { data?: { message?: string; errors?: { message?: string }[] } } };
        const conflict = 'Reference already exists';
        const data = response?.data;
        if (data !== undefined) {
            return data.message?.trim() === conflict || (data.errors ?? []).some(error => error.message?.trim() === conflict);
        }
        return /^Reference already exists(?: - https:\/\/\S+)?$/.test((message ?? '').trim());
    }

    private async ensureTagMatches({ tag, targetCommitish }: Pick<Release, 'tag' | 'targetCommitish'>, mustExist = false): Promise<void> {
        // GitHub uses a pre-existing tag instead of creating one at target_commitish.
        const taggedCommit = await this.tagTargetOf(tag);
        if (taggedCommit === undefined && mustExist) throw new Error(`Release tag '${tag}' does not exist after claiming it for '${targetCommitish}'.`);
        if (taggedCommit !== undefined && taggedCommit.toLowerCase() !== targetCommitish.toLowerCase()) {
            throw new VersionClaimedByAnotherCommit(tag, taggedCommit, targetCommitish);
        }
    }

    /**
     * GitHub marks every newly published release as the latest by default, so a release cut after a higher
     * version - a finalize re-run for an older decision, or a maintenance release - would take the latest
     * marker from it. Such a release is published with `make_latest: false`; anything else keeps GitHub's default.
     * A failed lookup keeps the default too: the marker is not worth failing a release over.
     */
    private async makeLatestFor(release: Pick<Release, 'tag' | 'isPrerelease'>, operation = 'creating'): Promise<'false' | undefined> {
        if (release.isPrerelease) return undefined;
        const version = semver.parse(this.stripTagPrefix(release.tag));
        if (!version) return undefined;

        try {
            const highest = this.highest(this.releaseVersions(await this.getAll()));
            if (!highest || !semver.gt(highest, version)) return undefined;
            this._logger.warn(`Release ${highest.version} is newer than '${release.tag}' - ${operation} '${release.tag}' without marking it as the latest release.`);
            return 'false';
        } catch (ex) {
            this._logger.warn('Could not compare with the published releases - leaving the latest release marker to GitHub.');
            this._logger.warn(ex);
            return undefined;
        }
    }

    /**
     * Always throws. A 403 on creating or publishing the release is most often the token being unable to create a tag on a
     * commit whose workflows differ from the default branch's - which only a comparison can tell from any other
     * refusal. Any other 403, and a comparison that itself fails, keep the original error.
     */
    private async explainForbidden(targetCommitish: string, rejection: unknown): Promise<never> {
        let defaultBranch: string;
        let differ: boolean;

        try {
            const { owner, repo } = this._context.repo;
            defaultBranch = (await this._octokit.repos.get({ owner, repo })).data.default_branch;
            const [atCommit, atDefaultBranch] = await Promise.all([
                this.workflowsTreeAt(targetCommitish),
                this.workflowsTreeAt(defaultBranch)
            ]);
            differ = atCommit !== atDefaultBranch;
        } catch (ex) {
            this._logger.warn('Could not compare the workflows of the commit with the default branch.');
            this._logger.warn(ex);
            throw rejection;
        }

        if (differ) throw new WorkflowsDifferFromDefaultBranch(targetCommitish, defaultBranch, rejection);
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

    private async getAll(): Promise<ExistingRelease[]> {
        const releases: ExistingRelease[] = [];
        for await (const release of this.listedReleases()) releases.push(release);
        return releases;
    }

    private async *listedReleases(): AsyncGenerator<ExistingRelease, void> {
        for (let index = 0; ; index++) {
            this._releasePageRequests[index] ??= this._releasePages.next();
            const page = await this._releasePageRequests[index];
            if (page.done) return;
            yield* page.value;
        }
    }

    private async *listReleasePages(): AsyncGenerator<ExistingRelease[], void> {
        const { owner, repo } = this._context.repo;
        // Preserve GitHub's listing order and follow its next-page links only as the caller needs them.
        for await (const page of this._octokit.paginate.iterator(this._octokit.repos.listReleases, { owner, repo, per_page: 100 })) {
            yield page.data;
        }
    }

    private async getTags(): Promise<ExistingTag[]> {
        const { owner, repo } = this._context.repo;
        return this._octokit.paginate(this._octokit.repos.listTags, { owner, repo, per_page: 100 });
    }
}
