import type { Difficulty, WordEntry } from './types.js';

export const OFFICIAL_CATEGORIES = [
  'Objetos',
  'Verbos',
  'Animais',
  'Brasil',
  'Países',
  'Comidas',
  'Bebidas',
  'Profissões',
  'Esportes',
  'Filmes e séries',
  'Jogos',
  'Personagens',
  'Lugares',
  'Natureza',
  'Corpo humano',
  'Tecnologia',
  'Transportes',
  'Música',
  'Internet e memes',
  'Cultura geral',
  'Marcas',
  'Instrumentos musicais',
  'Roupas e acessórios',
  'Celebridades',
  'Misturado',
] as const;

type CompactCat = Record<
  Exclude<Difficulty, 'random'>,
  Array<[term: string, synonyms?: string[], hints?: string[], rare?: boolean]>
>;

const RAW_BANK: Record<Exclude<(typeof OFFICIAL_CATEGORIES)[number], 'Misturado'>, CompactCat> = {
  Objetos: {
    easy: [
      ['Guarda-chuva', ['sombrinha', 'guarda chuva'], ['Protege da chuva']],
      ['Tesoura', ['tesourinha'], ['Corta papel']],
      ['Chave', ['chaves'], ['Abre portas']],
      ['Relógio', ['relogio de pulso'], ['Marca as horas']],
      ['Óculos', ['oculos de grau'], ['Usado no rosto para enxergar']],
      ['Cadeira', ['assento'], ['Móvel para sentar']],
      ['Garrafa', ['garrafinha'], ['Guarda líquidos']],
      ['Vassoura', [], ['Limpa o chão']],
    ],
    medium: [
      ['Ampulheta', ['relogio de areia'], ['Mede o tempo com areia']],
      ['Bússola', ['bussola'], ['Aponta para o norte']],
      ['Grampeador', [], ['Prende folhas de papel']],
      ['Cadeado', [], ['Tranca portões e malas']],
      ['Lanterna', [], ['Ilumina no escuro com pilhas']],
      ['Balança', [], ['Mede o peso']],
      ['Binóculo', ['binoculos'], ['Enxerga longe com duas lentes']],
      ['Extintor', ['extintor de incendio'], ['Apaga incêndios']],
    ],
    hard: [
      ['Candelabro', ['castical'], ['Suporte para várias velas']],
      ['Estetoscópio', [], ['Instrumento médico para ouvir batimentos']],
      ['Periscópio', [], ['Usado em submarinos para olhar acima da água']],
      ['Bigorna', [], ['Bloco de ferro do ferreiro']],
      ['abajur', ['luminaria de mesa'], ['Luminária com cúpula']],
      ['Catavento', ['cata-vento'], ['Gira com o sopro do vento']],
    ],
    extreme: [
      ['Astrolábio', [], ['Antigo instrumento naval de navegação pelas estrelas'], true],
      ['Sextante', [], ['Mede ângulos entre o horizonte e astros'], true],
      ['Metrônomo', [], ['Marca o andamento musical com pêndulo'], true],
      ['caleidoscópio', [], ['Tubo óptico com espelhos e padrões coloridos'], true],
    ],
  },
  Verbos: {
    easy: [
      ['Pular', ['saltar'], ['Sair do chão com impulso']],
      ['Dormir', ['cochilar'], ['Descansar de olhos fechados']],
      ['Chorar', ['lacrimejar'], ['Derramar lágrimas']],
      ['Correr', ['disparar'], ['Andar muito rápido']],
      ['Cantar', [], ['Soltar a voz com melodia']],
      ['Nadar', [], ['Mover-se na água']],
      ['Comer', ['mastigar'], ['Alimentar-se']],
    ],
    medium: [
      ['Mergulhar', [], ['Entrar fundo na água']],
      ['Escalar', ['escalada'], ['Subir uma montanha']],
      ['Espirrar', ['espirro'], ['Reação súbita pelo nariz']],
      ['Costurar', [], ['Unir tecidos com agulha e linha']],
      ['Equilibrar', [], ['Manter-se sem cair']],
      ['Fotografar', [], ['Registrar imagem com câmera']],
    ],
    hard: [
      ['Malabarismo', ['malabarizar'], ['Lançar vários objetos no ar sem derrubar']],
      ['Sussurrar', ['cochichar'], ['Falar bem baixinho no ouvido']],
      ['Barganhar', ['negociar'], ['Pedir desconto insistindo']],
      ['Levitar', ['flutuar'], ['Flutuar sem encostar no chão']],
    ],
    extreme: [
      ['Procrastinar', ['adiar'], ['Deixar tarefas importantes para depois'], true],
      ['Hipnotizar', ['hipnose'], ['Induzir transe com pêndulo'], true],
      ['Teletransportar', ['teletransporte'], ['Sumir de um ponto e surgir em outro'], true],
    ],
  },
  Animais: {
    easy: [
      ['Girafa', [], ['Pescoço muito comprido']],
      ['Elefante', [], ['Tem tromba grande']],
      ['Cachorro', ['cao'], ['Melhor amigo do homem']],
      ['Gato', ['gatinho'], ['Felino doméstico']],
      ['Borboleta', [], ['Inseto com asas coloridas']],
      ['Tartaruga', ['jabuti'], ['Carrega um casco']],
      ['Pinguim', [], ['Ave que não voa e vive no gelo']],
    ],
    medium: [
      ['Capivara', [], ['Maior roedor do mundo, típico da América do Sul']],
      ['Camaleão', [], ['Muda de cor para se camuflar']],
      ['Canguru', [], ['Salta e carrega filhote na bolsa']],
      ['Polvo', [], ['Animal marinho com oito tentáculos']],
      ['Pavão', [], ['Abre uma cauda cheia de olhos coloridos']],
      ['Tamanduá', ['tamandua bandeira'], ['Come formigas com língua comprida']],
    ],
    hard: [
      ['Ornitorrinco', [], ['Mamífero com bico de pato e cauda de castor']],
      ['Axolote', ['axolotl'], ['Salamandra aquática sorridente com brânquias externas']],
      ['Preguiça', ['bicho preguica', 'bicho-preguica'], ['Move-se bem devagar nas árvores']],
      ['Pelicano', [], ['Ave com grande bolsa no bico']],
    ],
    extreme: [
      ['Narval', [], ['Baleia do Ártico com dente em forma de chifre'], true],
      ['Pangolim', [], ['Mamífero coberto de escamas que vira bola'], true],
      ['Tardígrado', ['urso dagua'], ['Microanimal quase indestrutível'], true],
    ],
  },
  Brasil: {
    easy: [
      ['Cristo Redentor', ['cristo'], ['Monumento de braços abertos no Rio']],
      ['Pão de Açúcar', ['bondinho'], ['Morro famoso com bondinho no RJ']],
      ['Carnaval', [], ['Maior festa popular com trios e escolas de samba']],
      ['Açaí', ['acai na tigela'], ['Fruto roxo amazônico servido gelado']],
      ['Chinelo', ['havaianas'], ['Calçado aberto de borracha']],
      ['Brigadeiro', [], ['Doce de festa com chocolate e granulado']],
    ],
    medium: [
      ['Feijoada', [], ['Prato tradicional de feijão preto']],
      ['Capoeira', ['berimbau'], ['Arte marcial brasileira com música e roda']],
      ['Festa Junina', ['sao joao'], ['Fogueira, bandeirinhas e quadrilha']],
      ['Filtro de barro', ['filtro sao joao'], ['Clássico recipiente brasileiro de água fresca']],
      ['Pão de queijo', [], ['Quitanda mineira feita com polvilho']],
      ['Saci-Pererê', ['saci'], ['Personagem do folclore de gorro vermelho e uma perna só']],
    ],
    hard: [
      ['Curupira', [], ['Protetor da floresta com pés virados para trás']],
      ['Vitória-régia', ['vitoria regia'], ['Grande planta aquática circular da Amazônia']],
      ['Frevo', [], ['Dança pernambucana com sombrinha colorida']],
      ['Bumba meu boi', ['boi bumba'], ['Festa folclórica com boi bordado']],
    ],
    extreme: [
      ['Pelourinho', [], ['Centro histórico colorido de Salvador'], true],
      ['Lençóis Maranhenses', [], ['Dunas brancas com lagoas azuis no Nordeste'], true],
      ['Xilogravura', ['cordel'], ['Arte de gravura em madeira típica da literatura de cordel'], true],
    ],
  },
  Países: {
    easy: [
      ['Japão', ['japao'], ['Terra do sol nascente e do sushi']],
      ['Itália', ['italia'], ['País em formato de bota']],
      ['Egito', [], ['Terra das pirâmides e faraós']],
      ['França', ['franca'], ['País da Torre Eiffel']],
      ['Canadá', ['canada'], ['Folha de bordo vermelha na bandeira']],
    ],
    medium: [
      ['México', ['mexico'], ['País dos tacos, mariachis e pirâmides maias']],
      ['Austrália', ['australia'], ['Terra dos cangurus e da Ópera de Sydney']],
      ['Índia', ['india'], ['País do Taj Mahal']],
      ['Grécia', ['grecia'], ['Berço das Olimpíadas e do Partenon']],
      ['Suíça', ['suica'], ['Alpes, relógios e chocolates']],
    ],
    hard: [
      ['Noruega', [], ['País nórdico famoso pelos fiordes e vikings']],
      ['Marrocos', [], ['Mercados coloridos e deserto do Saara no norte da África']],
      ['Nova Zelândia', ['nova zelandia'], ['Ilhas da Oceania famosas pelo kiwi']],
      ['Islândia', ['islandia'], ['Ilha de vulcões, gêiseres e gelo']],
    ],
    extreme: [
      ['Madagascar', [], ['Grande ilha africana famosa pelos baobás e lêmures'], true],
      ['Butão', ['butao'], ['Reino nos Himalaias com um dragão na bandeira'], true],
      ['Nepal', [], ['Único país com bandeira de duas pontas triangulares'], true],
    ],
  },
  Comidas: {
    easy: [
      ['Pizza', [], ['Massa redonda com queijo e fatias']],
      ['Hambúrguer', ['cheeseburger'], ['Sanduíche com pão, carne e queijo']],
      ['Pipoca', [], ['Milho estourado no cinema']],
      ['Sorvete', ['casquinha'], ['Sobremesa gelada na casquinha']],
      ['Banana', [], ['Fruta amarela descascável']],
      ['Ovo frito', ['ovo estrelado'], ['Clara branca e gema amarela na frigideira']],
    ],
    medium: [
      ['Sushi', ['temaki'], ['Arroz japonês com peixe e alga']],
      ['Lasanha', [], ['Massa em camadas gratinada']],
      ['Coxinha', [], ['Salgado brasileiro em formato de gota']],
      ['Churrasco', ['espetinho'], ['Carne assada na brasa']],
      ['Panqueca', ['panquecas'], ['Discos empilhados com calda']],
      ['Croissant', [], ['Pão folhado francês em meia-lua']],
    ],
    hard: [
      ['Guacamole', [], ['Pasta mexicana feita de abacate']],
      ['Ratatouille', [], ['Prato francês de legumes fatiados em espiral']],
      ['Fondue', [], ['Panela aquecida para mergulhar pão no queijo ou chocolate']],
      ['Acarajé', ['acaraje'], ['Bolinho baiano de feijão-fradinho com vatapá']],
    ],
    extreme: [
      ['Strogonoff', ['estrogonofe'], ['Carne ao molho cremoso acompanhada de batata palha'], true],
      ['Tiramisu', ['tiramissu'], ['Sobremesa italiana em camadas com café e cacau'], true],
      ['Paella', [], ['Prato espanhol de arroz com frutos do mar na frigideira larga'], true],
    ],
  },
  Bebidas: {
    easy: [
      ['Café', ['cafezinho', 'xicara de cafe'], ['Bebida quente matinal escura']],
      ['Suco de laranja', ['laranjada'], ['Feito espremendo fruta cítrica']],
      ['Leite', ['copo de leite'], ['Bebida branca vinda da vaca']],
      ['Água de coco', ['coco verde'], ['Bebida tomada direto na fruta da praia']],
      ['Refrigerante', ['refri'], ['Bebida gaseificada em lata']],
    ],
    medium: [
      ['Limonada', [], ['Feita com limão, água e gelo']],
      ['Chimarrão', ['mate'], ['Tomado na cuia com bomba no Sul']],
      ['Milkshake', ['milk-shake'], ['Sorvete batido com leite e canudo']],
      ['Chá quente', ['cha'], ['Infusão de ervas na xícara']],
      ['Vitamina', [], ['Frutas batidas com leite no liquidificador']],
    ],
    hard: [
      ['Cappuccino', ['capuccino'], ['Café expresso com espuma cremosa de leite']],
      ['Caldo de cana', ['garapa'], ['Extraído na moenda na feira livre']],
      ['Espumante', ['champanhe'], ['Garrafa que estoura rolha em comemorações']],
    ],
    extreme: [
      ['Kombucha', [], ['Chá fermentado probiótico levemente gaseificado'], true],
      ['Matcha', ['cha matcha'], ['Chá verde japonês em pó batido com bambu'], true],
    ],
  },
  Profissões: {
    easy: [
      ['Bombeiro', ['bombeira'], ['Apaga incêndios com mangueira']],
      ['Médico', ['doutor', 'medica'], ['Cuida da saúde no hospital']],
      ['Professor', ['professora'], ['Ensina na sala de aula']],
      ['Cozinheiro', ['chef', 'chefe de cozinha'], ['Prepara pratos com chapéu alto']],
      ['Astronauta', [], ['Viaja ao espaço de capacete']],
    ],
    medium: [
      ['Fotógrafo', ['fotografa'], ['Trabalha com câmera profissional']],
      ['Detetive', ['investigador'], ['Investiga pistas com lupa']],
      ['Arquiteto', ['arquiteta'], ['Projeta plantas de edifícios']],
      ['Mágico', ['ilusionista'], ['Tira coelho da cartola']],
      ['Carteiro', [], ['Entrega encomendas e cartas']],
    ],
    hard: [
      ['Arqueólogo', ['arqueologa'], ['Escava fósseis e ruínas antigas']],
      ['Regente', ['maestro'], ['Conduz uma orquestra com batuta']],
      ['Relojoeiro', [], ['Conserta engrenagens minúsculas de relógios']],
      ['Mergulhador', ['escafandrista'], ['Trabalha submerso com cilindro']],
    ],
    extreme: [
      ['Cartógrafo', [], ['Especialista que desenha mapas geográficos'], true],
      ['Sommelier', [], ['Especialista na degustação e harmonização de bebidas'], true],
      ['Ventríloquo', [], ['Fala sem mover os lábios usando um boneco'], true],
    ],
  },
  Esportes: {
    easy: [
      ['Futebol', [], ['Bola na rede e chuteira']],
      ['Basquete', ['basquetebol'], ['Arremesso na cesta alta']],
      ['Vôlei', ['voleibol'], ['Bola por cima da rede com manchete']],
      ['Tênis', ['tenis de quadra'], ['Raquete e bolinha amarela']],
      ['Surfe', ['surf'], ['Equilibrar-se na prancha sobre ondas']],
    ],
    medium: [
      ['Skate', [], ['Manobras sobre prancha com quatro rodinhas']],
      ['Arco e flecha', ['tiro com arco'], ['Acertar o alvo concêntrico']],
      ['Boxe', [], ['Luta no ringue com luvas grandes']],
      ['Boliche', [], ['Derrubar dez pinos com bola pesada']],
      ['Sinuca', ['bilhar'], ['Taco e bolas numeradas na mesa verde']],
    ],
    hard: [
      ['Esgrima', [], ['Duelo com espada fina e máscara branca']],
      ['Salto com vara', [], ['Usar vara flexível para passar sobre sarrafo alto']],
      ['Curling', [], ['Deslizar pedras no gelo varrendo a pista']],
      ['Badminton', ['peteca'], ['Raquete leve e peteca']],
    ],
    extreme: [
      ['Decatlo', [], ['Competição olímpica composta por dez provas do atletismo'], true],
      ['Paraquedismo', ['salto de paraquedas'], ['Queda livre saltando de avião'], true],
      ['Bobsled', ['trenó no gelo'], ['Trenó aerodinâmico descendo pista de gelo'], true],
    ],
  },
  'Filmes e séries': {
    easy: [
      ['Titanic', [], ['Navio famoso que bateu num iceberg']],
      ['Rei Leão', ['o rei leao'], ['Filhote de leão erguido na pedra na África']],
      ['Toy Story', [], ['Brinquedos ganham vida quando humanos saem']],
      ['Homem-Aranha', ['spiderman'], ['Herói que lança teias entre prédios']],
      ['Harry Potter', [], ['Bruxo de óculos redondos e cicatriz de raio']],
    ],
    medium: [
      ['Parque dos Dinossauros', ['jurassic park'], ['Ilha com dinossauros recriados por DNA']],
      ['Procurando Nemo', [], ['Peixe-palhaço atravessa o oceano atrás do filho']],
      ['De Volta para o Futuro', [], ['Carro viajante do tempo a 88 milhas por hora']],
      ['Stranger Things', [], ['Crianças de bicicleta enfrentam o Mundo Invertido']],
      ['Shrek', [], ['Ogro verde que vive num pântano']],
    ],
    hard: [
      ['A Viagem de Chihiro', ['spirited away'], ['Menina em casa de banhos de espíritos no Japão']],
      ['O Mágico de Oz', ['magico de oz'], ['Estrada de tijolos amarelos e sapatos rubi']],
      ['Matrix', [], ['Chuva de código verde e desvio de balas em câmera lenta']],
      [' Cidade de Deus', ['cidade de deus'], ['Clássico do cinema nacional com câmera fotográfica']],
    ],
    extreme: [
      ['A Origem', ['inception'], ['Pião girando dentro de sonhos em camadas'], true],
      ['Interestelar', ['interstellar'], ['Viagem por buraco negro em busca de novo planeta'], true],
      ['O Auto da Compadecida', [], ['João Grilo e Chicó no sertão nordestino'], true],
    ],
  },
  Jogos: {
    easy: [
      ['Minecraft', [], ['Mundo inteiro feito de blocos quadrados']],
      ['Pac-Man', ['come-come'], ['Círculo amarelo comendo bolinhas e fugindo de fantasmas']],
      ['Xadrez', [], ['Tabuleiro 8x8 com rei, rainha e cavalo']],
      ['Tetris', [], ['Encaixar peças que caem do topo']],
      ['Jogo da velha', [], ['Grade 3x3 com X e O']],
    ],
    medium: [
      ['Super Mario', ['mario bros'], ['Encanador de boné vermelho pulando em canos verdes']],
      ['Pokémon', ['pikachu'], ['Capturar criaturas em bolas vermelhas e brancas']],
      ['Uno', [], ['Jogo de cartas coloridas com +4']],
      ['Dominó', ['domino'], ['Peças retangulares com pontinhos de 0 a 6']],
      ['Pipa', ['empinar pipa'], ['Brinquedo de papel e linha voando no céu']],
    ],
    hard: [
      ['Detetive', ['clue'], ['Jogo de tabuleiro sobre mistério em cômodos da mansão']],
      ['Pinball', ['fliperama'], ['Máquina inclinada com bolinha prateada e palhetas']],
      ['The Legend of Zelda', ['zelda'], ['Espada, escudo e a Triforce dourada']],
      ['Quebra-cabeça', ['puzzle'], ['Centenas de peças recortadas que formam imagem']],
    ],
    extreme: [
      ['Shadow of the Colossus', [], ['Escalar gigantes colossais de pedra'], true],
      ['Gamão', ['backgammon'], ['Antigo tabuleiro com 24 triângulos e dados'], true],
      ['Jenga', [], ['Torre de blocos de madeira onde não pode derrubar'], true],
    ],
  },
  Personagens: {
    easy: [
      ['Mickey', ['mickey mouse'], ['Camundongo de orelhas redondas pretas']],
      ['Pikachu', [], ['Mascote elétrico amarelo com bochechas vermelhas']],
      ['Bob Esponja', [], ['Mora num abacaxi no fundo do mar']],
      ['Batman', [], ['Herói morcego de capa preta']],
      ['Mônica', ['turma da monica'], ['Menina forte de vestido vermelho com coelhinho azul']],
    ],
    medium: [
      ['Pinóquio', ['pinoquio'], ['Boneco de madeira cujo nariz cresce']],
      ['Sherlock Holmes', [], ['Detetive de chapéu xadrez, lupa e cachimbo']],
      ['Chapolin', ['chapolin colorado'], ['Herói atrapalhado de anteninhas e marreta biônica']],
      ['Cebolinha', [], ['Cinco fios de cabelo e planos infalíveis']],
      ['Zorro', [], ['Espadachim mascarado que marca a letra Z']],
    ],
    hard: [
      ['Dom Quixote', [], ['Cavaleiro que enfrenta moinhos de vento']],
      ['Medusa', [], ['Figura mitológica com serpentes no lugar dos cabelos']],
      ['Pequeno Príncipe', ['o pequeno principe'], ['Menino de cachecol num pequeno asteroide com uma rosa']],
    ],
    extreme: [
      ['Frankenstein', ['monstro de frankenstein'], ['Criatura costurada reanimada por raios'], true],
      ['Conde Drácula', ['dracula'], ['Vampiro clássico da Transilvânia'], true],
    ],
  },
  Lugares: {
    easy: [
      ['Praia', [], ['Areia, mar e guarda-sol']],
      ['Hospital', [], ['Prédio com cruz vermelha e ambulância']],
      ['Escola', ['sala de aula'], ['Quadros, carteiras e livros']],
      ['Cinema', [], ['Telão escuro e poltronas']],
      ['Parque', ['parquinho'], ['Árvores, bancos e balanço']],
    ],
    medium: [
      ['Farol', [], ['Torre na costa com luz giratória para navios']],
      ['Biblioteca', [], ['Salão silencioso repleto de estantes de livros']],
      ['Aeroporto', [], ['Pista de pouso e torre de controle']],
      ['Castelo', [], ['Fortaleza medieval com torres e ponte levadiça']],
      ['Circo', [], ['Lona listrada com picadeiro']],
    ],
    hard: [
      ['Observatório', ['observatorio astronomico'], ['Cúpula aberta com grande telescópio']],
      ['Coliseu', [], ['Anfiteatro antigo em arcos em Roma']],
      ['Oásis', ['oasis'], ['Lagoa com palmeiras no meio do deserto']],
    ],
    extreme: [
      ['Machu Picchu', [], ['Cidade inca no alto das montanhas dos Andes'], true],
      ['Estação Espacial', [], ['Laboratório com painéis solares em órbita da Terra'], true],
    ],
  },
  Natureza: {
    easy: [
      ['Arco-íris', ['arco iris'], ['Sete cores curvas no céu após a chuva']],
      ['Vulcão', ['vulcao'], ['Montanha que cospe lava']],
      ['Cachoeira', ['cascata'], ['Queda de água entre pedras']],
      ['Sol', [], ['Estrela que ilumina o dia']],
      ['Cacto', [], ['Planta espinhosa do deserto']],
    ],
    medium: [
      ['Tornado', ['furacao', 'redemoinho'], ['Funil de vento giratório']],
      ['Iceberg', [], ['Bloco gigante de gelo flutuando no mar']],
      ['Eclipse', ['eclipse solar'], ['Lua cobrindo a luz do Sol']],
      ['Colmeia', [], ['Casa hexagonal das abelhas']],
      ['Recife de coral', ['corais'], ['Jardim colorido no fundo do mar']],
    ],
    hard: [
      ['Aurora boreal', [], ['Luzes verdes e onduladas no céu polar']],
      ['Gêiser', ['geiser'], ['Jato quente de água e vapor brotando do solo']],
      ['Estalactite', [], ['Pontas minerais penduradas no teto de cavernas']],
    ],
    extreme: [
      ['Bioluminescência', [], ['Luz natural emitida por seres vivos no escuro'], true],
      ['Fotossíntese', [], ['Planta transformando luz solar em energia'], true],
    ],
  },
  'Corpo humano': {
    easy: [
      ['Coração', ['coracao'], ['Órgão que bombeia sangue']],
      ['Olho', ['olhos'], ['Órgão da visão com cílios e pupila']],
      ['Mão', ['mao'], ['Palma com cinco dedos']],
      ['Dente', ['sorriso'], ['Usado para mastigar']],
      ['Orelha', ['ouvido'], ['Capta os sons']],
    ],
    medium: [
      ['Cérebro', ['cerebro'], ['Órgão do pensamento dentro do crânio']],
      ['Pulmão', ['pulmoes'], ['Par de órgãos da respiração']],
      ['Esqueleto', ['cranio', 'ossos'], ['Conjunto de ossos do corpo']],
      ['Sobrancelha', [], ['Arco de pelos acima dos olhos']],
      ['Cotovelo', [], ['Articulação do meio do braço']],
    ],
    hard: [
      ['Coluna vertebral', ['espinha dorsal'], ['Sequência de vértebras nas costas']],
      ['Impressão digital', ['digital'], ['Linhas únicas na ponta do dedo']],
      ['Cordas vocais', [], ['Vibram na garganta para produzir voz']],
    ],
    extreme: [
      ['DNA', ['dupla helice'], ['Espiral genética da vida'], true],
      ['Neurônio', ['neuronio'], ['Célula ramificada que transmite impulsos elétricos'], true],
    ],
  },
  Tecnologia: {
    easy: [
      ['Celular', ['smartphone'], ['Telefone de tela sensível ao toque']],
      ['Teclado', [], ['Cheio de teclas para digitar']],
      ['Mouse', [], ['Controla a seta na tela']],
      ['Robô', ['robo'], ['Máquina humanoide programável']],
      ['Wi-Fi', ['wifi'], ['Sinal sem fio em arcos']],
    ],
    medium: [
      ['Fone de ouvido', ['headphone'], ['Arco acolchoado para escutar música']],
      ['Drone', [], ['Pequena aeronave com quatro hélices e câmera']],
      ['Impressora 3D', [], ['Constrói objetos camada por camada']],
      ['Pen drive', ['pendrive'], ['Memória portátil ligada no USB']],
      ['Satélite', ['satelite'], ['Orbita o planeta transmitindo sinais']],
    ],
    hard: [
      ['Realidade virtual', ['oculos vr'], ['Visor imersivo 360 graus no rosto']],
      ['Placa-mãe', ['circuito integrado', 'microchip'], ['Placa cheia de trilhas e chips']],
      ['Código de barras', ['qr code'], ['Linhas lidas pelo laser no caixa']],
    ],
    extreme: [
      ['Fibra óptica', ['fibra optica'], ['Fio de vidro que transmite dados por pulsos de luz'], true],
      ['Criptografia', [], ['Cadeado digital transformando mensagem em código secreto'], true],
    ],
  },
  Transportes: {
    easy: [
      ['Bicicleta', ['bike'], ['Duas rodas e pedais']],
      ['Avião', ['aviao'], ['Voa com asas e turbinas']],
      ['Barco a vela', ['veleiro'], ['Navega empurrado pelo vento']],
      ['Trem', ['locomotiva'], ['Anda sobre trilhos com vagões']],
      ['Ônibus', ['onibus'], ['Transporte coletivo urbano']],
    ],
    medium: [
      ['Helicóptero', ['helicoptero'], ['Aeronave com grande hélice no topo']],
      ['Submarino', [], ['Embarcação que navega debaixo d’água']],
      ['Balão de ar quente', ['balao'], ['Cesto voador aquecido por chama']],
      ['Ambulância', ['ambulancia'], ['Veículo de emergência com sirene']],
      ['Teleférico', ['bondinho'], ['Cabine suspensa em cabos de aço']],
    ],
    hard: [
      ['Dirigível', ['zeppelin'], ['Grande aeronave oval inflada']],
      ['Gôndola', ['gondola'], ['Barco estreito conduzido com remo em Veneza']],
      ['Monotrilho', [], ['Trem elevado sobre um único trilho']],
    ],
    extreme: [
      ['Hovercraft', ['aerobarco'], ['Veículo anfíbio sobre colchão de ar'], true],
      ['Quebra-gelo', ['navio quebra-gelo'], ['Navio reforçado que abre caminho em mares congelados'], true],
    ],
  },
  Música: {
    easy: [
      ['Microfone', [], ['Amplifica a voz do cantor']],
      ['Nota musical', ['clave de sol'], ['Símbolo escrito na partitura']],
      ['Disco de vinil', ['vitrola', 'vinil'], ['Disco preto grande que gira na agulha']],
      ['Caixa de som', ['alto-falante'], ['Vibra emitindo graves e agudos']],
    ],
    medium: [
      ['Partitura', [], ['Folha com cinco linhas e notas']],
      ['Palco de show', ['concerto'], ['Iluminação, banda e plateia']],
      ['Karaokê', ['karaoke'], ['Cantar acompanhando a letra na tela']],
      ['DJ', ['mesa de dj'], ['Mixando faixas com fones e pick-ups']],
    ],
    hard: [
      ['Fita cassete', ['k7'], ['Fita magnética rebobinada com caneta']],
      ['Ópera', ['cantora de opera'], ['Canto lírico dramático no teatro']],
      ['Gramofone', [], ['Antigo toca-discos com grande corneta dourada']],
    ],
    extreme: [
      ['Sinfonia', ['orquestra sinfonica'], ['Grande conjunto de cordas, sopros e percussão'], true],
      ['Equalizador', [], ['Barras gráficas subindo e descendo com as frequências'], true],
    ],
  },
  'Internet e memes': {
    easy: [
      ['Emoji chorando de rir', ['emoji rindo'], ['Carinha amarela com lágrimas de riso']],
      ['Curtida', ['joinha', 'like'], ['Polegar levantado nas redes']],
      ['Selfie', [], ['Foto tirada de si mesmo com o braço esticado']],
      ['Hashtag', ['jogo da velha'], ['Símbolo # antes de palavras']],
    ],
    medium: [
      ['Live', ['transmissao ao vivo'], ['Câmera ligada com chat subindo em tempo real']],
      ['Carregando', ['buffering'], ['Círculo girando quando a internet trava']],
      ['Gato no teclado', [], ['Felino atrapalhando o home office']],
      ['Podcast', [], ['Dois microfones de mesa numa conversa gravada']],
    ],
    hard: [
      ['Nazaré confusa', ['meme da matematica'], ['Olhando para os lados cercada de fórmulas']],
      ['Cachorro no incêndio', ['this is fine'], ['Tomando café calmo enquanto tudo pega fogo']],
      ['Captcha', ['nao sou um robo'], ['Marcar todos os semáforos para provar que é humano']],
    ],
    extreme: [
      ['Efeito Mandela', [], ['Memória coletiva de algo que era diferente'], true],
      ['Rickroll', [], ['Link surpresa que leva a um clipe dançante dos anos 80'], true],
    ],
  },
  'Cultura geral': {
    easy: [
      ['Pirâmide', ['piramides'], ['Monumento triangular de pedra no deserto']],
      ['Coroa', [], ['Símbolo dourado na cabeça de reis']],
      ['Troféu', ['taca'], ['Prêmio erguido pelo campeão']],
      ['Bandeira quadriculada', [], ['Marca a chegada nas corridas']],
    ],
    medium: [
      ['Estátua da Liberdade', ['estatua da liberdade'], ['Segura uma tocha erguida em Nova York']],
      ['Cavalo de Troia', [], ['Grande cavalo de madeira usado como disfarce']],
      ['Bumerangue', [], ['Objeto curvo que volta quando lançado']],
      ['Trevo de quatro folhas', [], ['Planta rara símbolo de boa sorte']],
    ],
    hard: [
      ['Pedra de Roseta', [], ['Laje antiga que permitiu decifrar hieróglifos']],
      ['Yin Yang', ['yin-yang'], ['Círculo preto e branco representando equilíbrio']],
      ['Pêndulo de Newton', [], ['Cinco esferas metálicas suspensas que batem nas pontas']],
    ],
    extreme: [
      ['Caixa de Pandora', [], ['Baú mitológico que liberou todos os males e guardou a esperança'], true],
      ['Homem Vitruviano', [], ['Desenho de Leonardo da Vinci dentro de círculo e quadrado'], true],
    ],
  },
  Marcas: {
    easy: [
      ['Maçã mordida', ['apple'], ['Famosa fruta mordida da tecnologia']],
      ['Arcos dourados', ['mcdonalds'], ['Grande letra M amarela de fast-food']],
      ['Símbolo de correto', ['nike'], ['Traço curvo esportivo famoso']],
      ['Três listras', ['adidas'], ['Marca esportiva das três faixas paralelas']],
    ],
    medium: [
      ['Havaianas', [], ['Sandália brasileira de tiras clássica']],
      ['Guaraná Antarctica', ['guarana'], ['Refrigerante brasileiro da frutinha vermelha']],
      ['Ferrari', [], ['Cavalinho empinado sobre escudo amarelo']],
      ['Lego', [], ['Pecinhas plásticas coloridas de encaixar']],
    ],
    hard: [
      ['Michelin', ['boneco michelin'], ['Mascote branco feito de pneus empilhados']],
      ['Lacoste', [], ['Pequeno jacaré verde bordado na camisa']],
      ['Starbucks', [], ['Sereia verde de duas caudas no copo de café']],
    ],
    extreme: [
      ['Rolls-Royce', [], ['Escultura alada no capô de carros de luxo'], true],
      ['Linux', ['tux'], ['Pinguim sentado mascote do código aberto'], true],
    ],
  },
  'Instrumentos musicais': {
    easy: [
      ['Violão', ['violao'], ['Seis cordas e corpo acústico de madeira']],
      ['Piano', [], ['Teclas brancas e pretas em cauda']],
      ['Bateria', [], ['Tambores, pratos e baquetas']],
      ['Flauta', [], ['Tubo soprado com furinhos para os dedos']],
    ],
    medium: [
      ['Violino', [], ['Tocado no ombro com arco']],
      ['Sanfona', ['acordeao', 'acordeon'], ['Instrumento de fole típico do forró']],
      ['Saxofone', ['sax'], ['Instrumento dourado curvo de jazz']],
      ['Pandeiro', [], ['Aro com platinelas metálicas do samba']],
      ['Harpa', [], ['Grande moldura triangular cheia de cordas verticais']],
    ],
    hard: [
      ['Berimbau', [], ['Arco de madeira, arame e cabaça da capoeira']],
      ['Xilofone', [], ['Teclas de madeira tocadas com baquetas de ponta redonda']],
      ['Gaita de foles', [], ['Instrumento escocês com bolsa de ar e tubos']],
    ],
    extreme: [
      ['Theremin', ['teremim'], ['Instrumento eletrônico tocado movendo as mãos no ar sem encostar'], true],
      ['Alaúde', ['alaude'], ['Instrumento medieval de cordas com corpo bojudo'], true],
    ],
  },
  'Roupas e acessórios': {
    easy: [
      ['Chapéu', ['bone'], ['Usado na cabeça para proteger do sol']],
      ['Camiseta', ['camisa'], ['Peça básica de mangas curtas']],
      ['Tênis', ['sapato'], ['Calçado com cadarço']],
      ['Mochila', [], ['Bolsa carregada nas duas costas']],
      ['Meia', ['meias'], ['Veste os pés dentro do sapato']],
    ],
    medium: [
      ['Gravata', ['gravata borboleta'], ['Usada no colarinho em trajes sociais']],
      ['Cachecol', [], ['Enrolado no pescoço nos dias frios']],
      ['Capa de chuva', ['impermeavel'], ['Casaco amarelo para tempestades']],
      ['Coroa de flores', ['tiara'], ['Adorno usado no cabelo']],
      ['Cinto', [], ['Segura a calça com fivela']],
    ],
    hard: [
      ['Suspensório', ['suspensorios'], ['Tiras elásticas nos ombros que seguram a calça']],
      ['Monóculo', ['monoculo'], ['Uma única lente redonda presa em um olho com correntinha']],
      ['Quimono', ['kimono'], ['Traje tradicional japonês transpassado com faixa']],
    ],
    extreme: [
      ['Abotoadura', [], ['Joia pequena que fecha o punho de camisas sociais'], true],
      ['Cartola', [], ['Chapéu cilíndrico alto de gala ou mágicos'], true],
    ],
  },
  Celebridades: {
    easy: [
      ['Pelé', ['rei pele'], ['Rei do futebol brasileiro camisa 10']],
      ['Ayrton Senna', ['senna'], ['Ídolo brasileiro da Fórmula 1 de capacete amarelo']],
      ['Albert Einstein', ['einstein'], ['Físico de cabelos brancos arrepiados e E=mc²']],
      ['Charlie Chaplin', ['chaplin'], ['Bigodinho, bengala e chapéu-coco do cinema mudo']],
    ],
    medium: [
      ['Santos Dumont', [], ['Pai da aviação com o 14-Bis e chapéu panamá']],
      ['Frida Kahlo', ['frida'], ['Pintora mexicana com flores no cabelo']],
      ['Michael Jackson', [], ['Rei do pop fazendo o passo moonwalk de luva brilhante']],
      ['Silvio Santos', [], ['Microfone no peito e aviõezinhos para o auditório']],
    ],
    hard: [
      ['Leonardo da Vinci', ['da vinci'], ['Pintor da Mona Lisa e inventor renascentista']],
      ['Carmen Miranda', [], ['Turbante tropical repleto de frutas']],
      ['Mozart', [], ['Compositor clássico prodígio de peruca branca ao cravo']],
    ],
    extreme: [
      ['Marie Curie', [], ['Cientista pioneira da radioatividade com frascos brilhantes'], true],
      ['Machado de Assis', [], ['Fundador da Academia Brasileira de Letras de pince-nez e barba'], true],
    ],
  },
};

export const BUILTIN_WORDS: WordEntry[] = (() => {
  const entries: WordEntry[] = [];
  for (const [category, byDiff] of Object.entries(RAW_BANK)) {
    for (const diff of ['easy', 'medium', 'hard', 'extreme'] as const) {
      for (const [term, synonyms, hints, rare] of byDiff[diff]) {
        entries.push({
          term: term.trim(),
          category,
          difficulty: diff,
          synonyms: synonyms ?? [],
          hints: hints ?? [],
          rare: Boolean(rare),
        });
      }
    }
  }
  return entries;
})();

export function selectRandomWords(options: {
  categories: string[];
  difficulty: Difficulty;
  count: number;
  usedTerms: Set<string>;
  extraWords?: WordEntry[];
  dualCategoryMix?: boolean;
}): WordEntry[] {
  const { categories, difficulty, count, usedTerms, extraWords = [], dualCategoryMix } = options;

  let effectiveCategories = categories.filter((c) => c !== 'Misturado');
  if (dualCategoryMix && effectiveCategories.length < 2) {
    const pool = OFFICIAL_CATEGORIES.filter((c) => c !== 'Misturado');
    const first = pool[Math.floor(Math.random() * pool.length)];
    const second = pool[(pool.indexOf(first) + 7) % pool.length];
    effectiveCategories = [first, second];
  }

  const allPool = [...BUILTIN_WORDS, ...extraWords];
  let filtered = allPool.filter((w) => {
    const catOk =
      categories.includes('Misturado') ||
      effectiveCategories.length === 0 ||
      effectiveCategories.includes(w.category) ||
      extraWords.includes(w);
    const diffOk = difficulty === 'random' || w.difficulty === difficulty;
    return catOk && diffOk;
  });

  if (filtered.length < count) {
    filtered = allPool.filter((w) => difficulty === 'random' || w.difficulty === difficulty);
  }
  if (filtered.length < count) {
    filtered = allPool;
  }

  let unused = filtered.filter((w) => !usedTerms.has(w.term.toLowerCase()));
  if (unused.length < count) {
    unused = filtered;
  }

  const shuffled = [...unused];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, count);
}

export function getWordOfTheDay(date = new Date()): WordEntry {
  const dayKey = `${date.getUTCFullYear()}-${date.getUTCMonth() + 1}-${date.getUTCDate()}`;
  let hash = 2166136261;
  for (let i = 0; i < dayKey.length; i++) {
    hash ^= dayKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const idx = Math.abs(hash) % BUILTIN_WORDS.length;
  return BUILTIN_WORDS[idx];
}
