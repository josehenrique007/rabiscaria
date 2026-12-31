FROM node:22-slim

# O migrador do Prisma precisa do OpenSSL
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3001
EXPOSE 3001

# Aplica as migrações pendentes e só então sobe o servidor
CMD ["npm", "run", "start:prod"]
