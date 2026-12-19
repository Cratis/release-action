import { beforeEach, describe, it } from 'vitest';

import { anOpenIssue, comment } from '../given/an_open_issue';

// Looking for an earlier comment is bounded; past the bound the comment is posted rather than searched for.
describe('when closing an issue whose earlier comment is past the pages looked at', () => {
    let issue: ReturnType<typeof anOpenIssue>;

    beforeEach(async () => {
        issue = anOpenIssue([...Array.from({ length: 10 }, () => [{ body: 'Discussion' }]), [{ body: comment }]]);
        await issue.issues.close(12, comment);
    });

    it('should post the comment', () => {
        issue.createComment.calledOnce.should.be.true;
    });
});
