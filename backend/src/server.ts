import { createApp } from './app';
import { env } from './utils/env';

const app = createApp();

app.listen(env.port, () => {
  console.log(`Signal to Decision API listening on http://localhost:${env.port}`);
});
