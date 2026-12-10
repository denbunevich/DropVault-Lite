import 'dotenv/config';
import express from 'express';

export const app = express();

app.get('/health', (_request, response) => {
  response.json({ ok: true });
});

const port = Number(process.env.PORT ?? 4001);

if (process.env.NODE_ENV !== 'test') {
  app.listen(port, () => {
    console.log(`mock-pay listening on http://localhost:${port}`);
  });
}
