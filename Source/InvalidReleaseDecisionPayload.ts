/** The error raised when finalize cannot use the release decision it received. */
export class InvalidReleaseDecisionPayload extends Error {

    constructor(check: string) {
        super(`Invalid release-decision: ${check}. Nothing was released.`);
        this.name = 'InvalidReleaseDecisionPayload';
    }
}
