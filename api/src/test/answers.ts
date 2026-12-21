/** Core's error answer: its status, code, message and data, as oRPC sends a defined error. */
export const failure = (status: number, code: string, message: string, data?: unknown) =>
  Response.json({ defined: true, status, code, message, data }, { status });

export const notFound = (message = 'Not found') => failure(404, 'NOT_FOUND', message);
