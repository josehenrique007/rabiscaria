import 'dotenv/config';
import { createRabiscariaServer } from './index.js';

const port = Number(process.env.PORT || 3001);
const { httpServer } = createRabiscariaServer({ serveStaticDist: true });

httpServer.listen(port, '0.0.0.0', () => {
  console.log(`[Rabiscaria] Servidor multiplayer online em http://localhost:${port}`);
});

process.on('SIGTERM', () => {
  httpServer.close(() => process.exit(0));
});
