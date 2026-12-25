import { Actor } from 'apify';
import { createApp } from './mcp.js';
import { runBatch } from './execute.js';

const { APIFY_META_ORIGIN, MCP_SERVER_MODE, ACTOR_WEB_SERVER_PORT, APIFY_CONTAINER_PORT } = process.env;
if (APIFY_META_ORIGIN === 'STANDBY' || MCP_SERVER_MODE === '1') {
  if (Actor.isAtHome()) await Actor.init();
  const port = Number(ACTOR_WEB_SERVER_PORT || APIFY_CONTAINER_PORT || 8080);
  createApp().listen(port, () => console.log('DataForge listening on', port));
} else {
  await Actor.init();
  try {
    await runBatch(await Actor.getInput());
    await Actor.exit();
  } catch (error) {
    console.error('Batch failed', error instanceof Error ? error.message : 'Invalid input');
    await Actor.exit({ exitCode: 1 });
  }
}
