import { once } from 'node:events';
import { createServer, type AddressInfo } from 'node:net';
import { expect, it } from 'vitest';
import { gitOutput } from './git.ts';
import { REPO_ROOT } from './repo-root.ts';

it('gives up on a server that never answers, and takes it for no answer', async () => {
  // The call below blocks this process, so the connection is taken and nothing is ever sent back.
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  try {
    const url = `git://127.0.0.1:${String(port)}/invented`;
    expect(gitOutput(['ls-remote', url], REPO_ROOT, 1_000)).toBeUndefined();
  } finally {
    server.close();
  }
});
