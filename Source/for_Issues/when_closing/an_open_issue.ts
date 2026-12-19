import sinon from 'sinon';
import { beforeEach, describe, it } from 'vitest';

import { anOpenIssue, comment } from '../given/an_open_issue';

// A retry after the comment was posted but closing failed finds its own comment and only closes the issue.
describe.each([
    ['without the comment', [[{ body: 'Something else' }]], 1],
    ['already carrying the comment from an earlier attempt', [[{ body: 'Something else' }], [{ body: comment }]], 0]
])('when closing an open issue %s', (_, commentPages, comments) => {
    let issue: ReturnType<typeof anOpenIssue>;
    let closed: boolean;

    beforeEach(async () => {
        issue = anOpenIssue(commentPages);
        closed = await issue.issues.close(12, comment);
    });

    it('should say why it is closed exactly once', () => {
        issue.createComment.callCount.should.equal(comments);
    });

    it('should close the issue', () => {
        issue.update.calledOnceWith(sinon.match({ issue_number: 12, state: 'closed' })).should.be.true;
    });

    it('should report that it closed the issue', () => {
        closed.should.be.true;
    });
});
