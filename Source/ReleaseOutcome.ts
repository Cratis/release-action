export type ReleaseOutcome =
    /** The decided release was created. */
    | 'created'
    /** A release for the decided tag already points at the decided commit. */
    | 'already-released'
    /** Another release already points at the decided commit. */
    | 'commit-already-released'
    /** There was no decision to create a release. */
    | 'not-requested'
    /** Release creation was left to the finalize action. */
    | 'deferred';
