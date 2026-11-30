import { PullRequest } from './PullRequest';

export type MergeTimeDescription = { body: string } | { unavailableReason: string };

export interface IPullRequests {
    getMergedPullRequest(): Promise<PullRequest | undefined>;
    getCurrentPullRequest(): Promise<PullRequest | undefined>;
    getDescriptionAtMerge(number: number): Promise<MergeTimeDescription>;
}
