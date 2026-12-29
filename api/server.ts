import { getSingletonServer } from '../server/index.js';

const { httpServer } = getSingletonServer();

export default httpServer;
