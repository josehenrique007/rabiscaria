import 'dotenv/config';
import { createRabiscariaServer } from './index.js';
import { checkDatabaseConnection } from './storage/prismaClient.js';

const SHUTDOWN_TIMEOUT_MS = 8000;

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    if (!process.env.SESSION_SECRET) {
      throw new Error('Defina SESSION_SECRET com um valor longo e aleatório.');
    }
    // Sem banco, perfis e ranking cairiam em um arquivo local que some a cada deploy
    if (!(await checkDatabaseConnection())) {
      throw new Error('PostgreSQL indisponível. Confira DATABASE_URL.');
    }
  }

  const port = Number(process.env.PORT || 3001);
  const { httpServer, io } = createRabiscariaServer({ serveStaticDist: true });

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`[Rabiscaria] Servidor multiplayer online na porta ${port}`);
  });

  const shutdown = () => {
    // Fecha os WebSockets primeiro; sem isso o processo ficaria preso até ser morto
    setTimeout(() => process.exit(0), SHUTDOWN_TIMEOUT_MS).unref();
    io.close(() => process.exit(0));
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

main().catch((err: Error) => {
  console.error(`[Rabiscaria] Não foi possível iniciar: ${err.message}`);
  process.exit(1);
});
