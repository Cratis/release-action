// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** A draft release and the commit recorded before GitHub creates its tag. */
export type ReleaseDraft = {
    id: number;
    tag: string;
    targetCommitish: string;
};
