import { serve } from './server';
import { Session } from './session';

// The Tijori MCP server. Claude starts it for a session and talks to it over stdin and stdout.
// Logs go to stderr, so they never mix with the protocol.
const session = new Session();
process.on('uncaughtException', (e) => console.error('[tijori-mcp]', e));
process.on('unhandledRejection', (e) => console.error('[tijori-mcp]', e));
console.error('[tijori-mcp] ready.', session.status());
serve(session);
