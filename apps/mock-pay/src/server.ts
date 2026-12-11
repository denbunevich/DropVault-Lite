import 'dotenv/config';
import { buildProviderApp } from './app';

const port = Number(process.env.PORT ?? 4001);
const apiUrl = process.env.API_URL ?? 'http://localhost:4000';
const webUrl = process.env.WEB_URL ?? 'http://localhost:5173';

const app = buildProviderApp({ apiUrl, webUrl });

if (process.env.NODE_ENV !== 'test') {
  app.listen(port, () => {
    console.log(`mock-pay listening on http://localhost:${port}`);
  });
}

export { app };
