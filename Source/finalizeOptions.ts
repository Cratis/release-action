import { getInput } from '@actions/core';

/** What the finalize action was asked to do about drafts. An omitted `draft` stays undefined. */
export type FinalizeOptions = {
    draft?: boolean;
    releaseId?: number;
};

/**
 * Reads the draft and release-id inputs. An omitted `draft` is left undecided rather than defaulted to `false`,
 * so that finalize without it keeps behaving as it did before drafts existed.
 */
export const readFinalizeOptions = (): FinalizeOptions => {
    const draftInput = getInput('draft').trim().toLowerCase();
    if (draftInput !== '' && draftInput !== 'true' && draftInput !== 'false') throw new Error("draft must be 'true' or 'false'.");

    const releaseIdInput = getInput('release-id').trim();
    if (releaseIdInput !== '' && !/^[1-9][0-9]*$/.test(releaseIdInput) || !Number.isSafeInteger(Number(releaseIdInput))) throw new Error('release-id must be the numeric id of a release.');

    return {
        draft: draftInput === '' ? undefined : draftInput === 'true',
        releaseId: releaseIdInput === '' ? undefined : Number(releaseIdInput)
    };
};
