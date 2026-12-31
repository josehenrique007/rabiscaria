# Rabiscaria — Jogo Online Multiplayer de Desenho e Adivinhação

**Rabiscaria** é um jogo multiplayer online em tempo real de desenho rápido e adivinhação desenvolvido do zero com identidade visual de ateliê brasileiro, servidor autoritativo e ampla personalização.

- **Repositório GitHub:** [https://github.com/josehenrique007/rabiscaria](https://github.com/josehenrique007/rabiscaria)

---

## Principais Funcionalidades

1. **Identidade Simples e Segura (`Nome#001`)**
   - Acesso imediato sem necessidade de cadastro de e-mail ou senha.
   - Validação de unicidade no servidor (`José#001`), sugestão automática de tags disponíveis, 12 avatares ilustrados em SVG, molduras desbloqueáveis e token assinado via HMAC-SHA256 salvo no navegador.

2. **Multiplayer Real em Tempo Real (Socket.IO + Node.js)**
   - Salas **Públicas** (com listagem global em tempo real e Entrada Rápida) e **Privadas** (código exclusivo e link direto `?room=CODIGO`).
   - Sistema completo de Lobby, prontidão, **Espectadores**, transferência automática de anfitrião, votação de expulsão (*vote-kick*) e reconexão automática com recuperação do estado da partida e dos traços.

3. **9 Modos de Jogo + Rotação Automática + Laboratório de Regras**
   - **Clássico**, **Modo Equipes** (Coral vs Turquesa com placar individual e coletivo), **Palavra Proibida** (restrições automáticas de cores, formas e ferramentas validadas no servidor), **Desafio Relâmpago**, **Desenho às Cegas**, **Todos Desenham**, **Sobrevivência**, **Telefone sem Fio** e **Desafio de Interpretação**.
   - **Laboratório de Regras:** mutadores combináveis (apenas 3 cores, 25s, pincel de tamanho aleatório, sem borracha, quadro espelhado, mistura dupla de temas e palavras extremas).

4. **Quadro de Desenho Avançado (HTML5 Canvas)**
   - Lápis, 4 estilos de pincel (redondo, marcador, caligráfico e spray), borracha, limpeza de área, balde de tinta (*flood fill*), linha reta, retângulo, círculo, conta-gotas, controle de espessura e opacidade, zoom, movimentação (*pan*), desfazer/refazer, paletas personalizadas salvas e cursor remoto sincronizado.
   - Suporte unificado via `PointerEvents` para mouse, telas *touch* e canetas digitais.

5. **25 Categorias Oficiais (1.920 Palavras — 80 por Grupo) + Estúdio de Pacotes**
   - Banco estruturado em 24 categorias temáticas com **80 palavras únicas cada** (1.920 palavras + modo `Misturado`) e 4 níveis de dificuldade (`Fácil`, `Médio`, `Difícil`, `Extremo` + `Aleatória`), além de pacotes curados com 76 palavras cada.
   - Validador estrito + sistema privado **QUASE** no servidor: exige a palavra exata para pontuar (ignorando apenas maiúsculas/minúsculas e acentuação — ex.: `Pokémon` aceita `pokemon`). Quando o jogador quase acerta (`pukemon`, `pokemons`), o servidor **oculta a palavra para os demais jogadores**, exibe a tentativa apenas para ele e dispara o aviso **QUASE**; nomes diferentes (`pikachu`) seguem como palpite incorreto comum.
   - Criação, edição, importação/exportação JSON, compartilhamento, curtidas e denúncia/moderação de pacotes da comunidade.

6. **Perfil, Progressão, Amigos, Eventos & Rankings**
   - Desenhos totalmente efêmeros em tempo real (não são salvos no servidor nem em galeria após as rodadas/partidas).
   - Progressão com XP, níveis, 9 conquistas, medalhas cosméticas, histórico de partidas, lista de amigos com status online, convites para salas e grupos permanentes.
   - **Palavra Secreta do Dia**, desafios diários, torneios semanais e rankings Semanal, Mensal e Geral.

7. **Aba Independente de Configurações & 6 Temas Visuais Completos**
   - 6 estilos completos de interface: **Clássico Ateliê**, **Retrô 90s**, **Minimalista Suíço**, **Colorido Risografia**, **Noturno Nanquim** e **Papel & Lápis**.
   - Controles de escala, tipografia, áudio sintetizado via Web Audio API, atalhos editáveis, alto contraste e filtros para daltonismo (*Protanopia*, *Deuteranopia*, *Tritanopia*).

---

## Arquitetura do Projeto

```text
rabiscaria/
├── api/server.ts                 # Função Node.js Fluid Compute para Vercel (REST + WebSockets)
├── prisma/schema.prisma          # Modelagem relacional PostgreSQL com Prisma ORM
├── shared/                       # Tipos, constantes, temas e banco de 25 categorias
├── server/
│   ├── index.ts                  # Servidor HTTP unificado (Express + Socket.IO)
│   ├── standalone.ts             # Entrada standalone Node.js / Docker
│   ├── routes/apiRouter.ts       # API REST (/api/*) + métricas Vercel
│   ├── services/                 # RoomManager, WordValidator, ProgressionService
│   └── storage/                  # Repositório Prisma/PostgreSQL + Redis/Blob fallback
├── src/
│   ├── components/               # Componentes React + CSS Modules + Canvas + Replay
│   ├── services/                 # Cliente REST, Socket.IO, Web Audio, Preferências
│   └── styles/                   # Design Tokens e 6 Temas Visuais
└── tests/                        # Testes de integração: multiplayer, banco e modos de jogo
```

---

## Instalação e Execução Local

### Pré-requisitos
- **Node.js 22+**
- **Docker** (opcional, recomendado para subir PostgreSQL 16 e Redis 7 em um comando)

### 1. Configurar variáveis de ambiente e dependências

```bash
cp .env.example .env
npm install
```

### 2. Subir PostgreSQL e Redis (via Docker Compose) e sincronizar o Prisma

```bash
docker compose up -d
npx prisma generate
npx prisma migrate deploy
```

*(Caso execute sem PostgreSQL local ativo, o repositório utiliza automaticamente persistência local durável em arquivo JSON para desenvolvimento imediato.)*

### 3. Iniciar Frontend e Backend em modo desenvolvimento

```bash
npm run dev
```

- Frontend Vite: `http://localhost:5173`
- Servidor REST + Socket.IO: `http://localhost:3001`

### 4. Executar Testes Automatizados e Verificação de Tipos

```bash
npm run typecheck
npm test
npm run build
```

---

## Publicação na Internet

A página fica no Vercel e o servidor do jogo em **um único processo contínuo**, com PostgreSQL.

As salas vivem na memória do servidor. Em funções serverless, dois jogadores podem cair em instâncias diferentes e não se encontrar, e a conexão cai no limite de tempo da função. Pelo mesmo motivo, **não use mais de uma instância**. Um novo deploy ou reinício encerra as partidas em andamento; perfis, ranking e pacotes ficam no banco.

### 1. Servidor e banco

**Render:** em *New > Blueprint*, escolha este repositório. O `render.yaml` cria o servidor, o banco e o `SESSION_SECRET`.

**Railway:** crie um projeto a partir deste repositório (o `Dockerfile` é detectado), adicione um PostgreSQL e defina no serviço do jogo:

| Variável | Valor |
| --- | --- |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| `SESSION_SECRET` | resultado de `openssl rand -hex 32` |
| `CORS_ORIGIN` | `https://rabiscaria.vercel.app` |

Gere um domínio público e use `/api/health` como verificação de saúde.

O contêiner aplica as migrações (`prisma migrate deploy`) antes de subir. Em produção, ele se recusa a iniciar sem `SESSION_SECRET` ou sem banco. Confirme em `https://SEU-SERVIDOR/api/health` que a resposta traz `"storage":"postgresql"`.

Se o seu banco já foi criado com `prisma db push`, rode uma vez `npx prisma migrate resolve --applied 20261230000000_init`.

### 2. Página no Vercel

Em *Settings > Environment Variables*, crie `VITE_SERVER_URL` com o endereço do servidor (por exemplo, `https://rabiscaria-servidor.onrender.com`) e faça um novo deploy. A variável é lida no build.

Os perfis salvos no Vercel Blob não são copiados para o PostgreSQL: os jogadores se identificam de novo.

### Só no Vercel (testes)

Sem `VITE_SERVER_URL`, a página usa a função `api/server.ts`. Serve para testar com pouca gente, com as limitações acima. Defina `SESSION_SECRET` também nesse caso: sem ele, vale uma chave pública que está no código.
