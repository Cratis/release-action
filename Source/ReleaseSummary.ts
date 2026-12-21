// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** A release read back by its id, whether it is still a draft or already published. */
export type ReleaseSummary = {
    id: number;
    tag: string;
    targetCommitish: string;
    draft: boolean;
};
