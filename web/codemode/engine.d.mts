export function executeWithTransport(
  code: string,
  send: (path: string, init: RequestInit) => Promise<Response>
): Promise<unknown>;
