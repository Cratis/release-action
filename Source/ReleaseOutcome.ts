export type ReleaseOutcome =
    /** The decided release was created. */
    | 'created'
    /** The decided release was created as a draft. */
    | 'draft-created'
    /** A draft for the decided tag already points at the decided commit. */
    | 'draft-exists'
    /** The existing draft for the decision was published. */
    | 'published-draft'
    /** A release for the decided tag already points at the decided commit. */
    | 'already-released'
    /** Another release already points at the decided commit. */
    | 'commit-already-released'
    /** There was no decision to create a release. */
    | 'not-requested'
    /** Release creation was left to the finalize action. */
    | 'deferred';
