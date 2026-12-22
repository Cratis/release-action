import { SemVer } from 'semver';

import { Release } from './Release';
import { ReleaseDraft } from './ReleaseDraft';
import { ReleasedVersion } from './ReleasedVersion';
import { ReleaseSummary } from './ReleaseSummary';

/**
 * Defines the GitHub releases of the repository the action is running for.
 */
export interface IReleases {
    /**
     * Gets the highest version that has been released, defaulting to `0.0.0` when nothing has been released.
     */
    getLatestReleaseVersion(): Promise<SemVer>;

    /** The latest stable release tag's commit, or undefined before the first release/tag. */
    getLatestReleaseCommit?(): Promise<string | undefined>;

    /**
     * The commit the release for a tag points at, or undefined when there is no release for the tag. This is the
     * definitive idempotency check - GitHub rejects a second release for the same tag, and a version already
     * published must never be released twice. The commit tells a re-run, which finds its own release, apart from
     * a run that lost the version to another commit.
     */
    targetOf(tag: string): Promise<string | undefined>;

    /**
     * The commit a tag points at, whether or not a release was made from it, or undefined when the tag does
     * not exist.
     */
    tagTargetOf(tag: string): Promise<string | undefined>;

    /**
     * The published notes of the release for a tag, or undefined when there is no release for the tag.
     */
    notesOf(tag: string): Promise<string | undefined>;

    /** Finds every draft by its intended tag, which may not exist as a Git ref yet. */
    draftsFor(tag: string): Promise<ReleaseDraft[]>;

    /** Reads a release by its id, or undefined when it does not exist (deleted, or never existed). */
    releaseById(id: number): Promise<ReleaseSummary | undefined>;

    /**
     * Publishes a draft in place and returns its published notes. The release is first re-read by id and must still
     * be a draft for the draft's tag and commit, and the publish request sends neither tag nor target. The tag is claimed at the draft's
     * commit without force, and read back afterwards: `VersionClaimedByAnotherCommit` is thrown when the tag
     * is, or has become, another commit's - before publishing in the first case, after in the second.
     */
    publishDraft(draft: ReleaseDraft, isPrerelease: boolean): Promise<string>;

    /**
     * Whether a release already points at a commit, optionally excluding the release with the given id.
     * With `byTag`, release tags take precedence over stored targets. A draft without a tag is checked against
     * the commit its stored target resolves to.
     */
    existsForSha(sha: string, publishedOnly?: boolean, byTag?: boolean, excludedId?: number): Promise<boolean>;

    /**
     * The single published (non-draft, non-prerelease) release targeting the commit, or undefined when there
     * is none or more than one, or when its tag without the prefix is not a canonical stable SemVer version.
     */
    releasedVersionFor(sha: string): Promise<ReleasedVersion | undefined>;

    /**
     * Creates the release. When a release for the tag turns out to exist already, it is left alone if it points
     * at the same commit, and `VersionClaimedByAnotherCommit` is thrown if it points at another. A 403 caused by the commit's workflows differing from the default branch's is thrown
     * as `WorkflowsDifferFromDefaultBranch`; any other 403 keeps its original error. Resolves to the id of the
     * release it created, or undefined when none was created by this call.
     */
    create(release: Release): Promise<number | undefined>;
}
