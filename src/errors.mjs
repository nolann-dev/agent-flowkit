/** Expected, user-facing failure. exitCode 1 = operational error, 2 = usage error. */
export class FlowkitError extends Error {
  constructor(message, exitCode = 1) {
    super(message);
    this.name = 'FlowkitError';
    this.exitCode = exitCode;
  }
}
