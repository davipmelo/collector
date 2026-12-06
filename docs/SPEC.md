# Especificação do produto

## Layout

```
┌──────────────┬───────────────────────────────────────┬──────────────┐
│              │  Barra de filtros (estilo Lightroom)  │              │
│  Sidebar     ├───────────────────────────────────────┤  Sidebar     │
│  esquerda    │                                       │  direita     │
│              │   Mosaico  /  Imagem em tela cheia    │              │
│  Organização │                                       │  Informações │
│  pastas,     │                                       │  metadados,  │
│  subpastas,  │                                       │  tags, cores,│
│  tags,       │                                       │  estrelas,   │
│  pastas      │                                       │  notas, URL  │
│  inteligentes│                                       │  de origem   │
└──────────────┴───────────────────────────────────────┴──────────────┘
```

## Visualizações

- **Mosaico** (estilo Pinterest): visualização principal. Tamanho das miniaturas em 7 níveis (100 a 560 px), marcados no slider
- Settings → Mosaic: cantos arredondados (0, 4, 10, 18 px) e espaço entre itens (0, 3, 10, 20 px)
- **Fundo da galeria** (clique direito no vazio → Background): padrão do tema, branco, 3 cinzas ou preto; vale no mosaico e na imagem única
- Ordenação: a seta ao lado do nome inverte a ordem; o nome abre o menu
- **Imagem única**: um item em tela cheia, navegando com as setas. Barra de zoom (Ajustar, 100%, −, +, porcentagem editável); `Z` alterna Ajustar/100%. Voltar ao mosaico restaura a posição exata
- **Modo foco** (`F`): esconde todos os painéis, só a galeria ou a imagem
- Vídeos: **capturar frame** (`C`) salva o quadro atual como nova imagem
- Grade fixa e lista ficam **fora** do escopo (decisão do usuário)

## Entrada de conteúdo

- **Colar do clipboard** (Ctrl/Cmd+V): prioriza o arquivo ou a URL original; só cai para a imagem decodificada se não houver alternativa
- Botão **Importar** (arquivos e pastas)
- **Arrastar e soltar** arquivos e imagens do navegador
- A **URL de origem** é sempre guardada quando disponível
- **Links do YouTube** colados ou arrastados viram itens: miniatura e título do vídeo, sem baixar o vídeo; no item único, o vídeo toca no player do YouTube
- **Textos** colados ou arrastados (que não sejam links) viram cartões de texto, editáveis no item único; clique direito na galeria → **Novo texto**
- **Origem** (painel direito, um item): **Buscar por imagem** no Google Lens, Bing, Yandex ou TinEye, e **Trocar por versão maior** (arquivo ou área de transferência), mantendo toda a organização
- **Originais nunca são alterados**: nem recomprimidos, nem redimensionados

## Saída de conteúdo

- Clique direito → **Copiar**: coloca a imagem no clipboard para colar em Canva, Docs, Figma etc.
- Clique direito → **Copiar arquivo**: copia o arquivo original (vídeos, GIFs animados)
- **Arrastar para fora** do app: leva o arquivo original para qualquer programa ou pasta
- Clique direito → **Mostrar no Explorer/Finder**
- Botão **Exportar** (ao lado de Importar): ZIP com os originais dos itens selecionados, sem alteração. PDF no futuro

## Marcações

- **Estrelas** de 1 a 5 (teclas 1–5, 0 remove)
- **Favorito** (tecla P, U remove)
- **Rótulos de cor** (vermelho, amarelo, verde, azul, roxo)
- **Tags** (podem ser criadas antes de usar, pelo + na barra lateral), **notas** e **URL de origem**
- **Data de criação** real: câmera (EXIF) → site (Last-Modified) → arquivo

## Pastas

- Clicar numa pasta mostra suas propriedades no painel direito: nome, cor, notas, local, contagens, tamanho, capa
- A capa ocupa toda a largura no topo do painel. Rolar sobre a capa dá zoom e arrastar escolhe o enquadramento (guardado na pasta como `coverPos`: "x% y% zoom"); duplo clique volta ao padrão
- Na barra lateral, uma linha vertical liga a pasta às suas subpastas
- **Uncategorized** mostra os itens que não estão em nenhuma pasta
- **Várias pastas e tags de uma vez**: Ctrl/Cmd+clique soma ou tira uma; Shift+clique pega uma sequência. A galeria mostra os itens de **qualquer** uma ou só os que estão em **todas** (botões ao lado da contagem, no topo)
- Arrastar itens para uma pasta **adiciona** (o item continua onde estava). Com **Shift**, dentro de uma pasta, **move** (sai da pasta aberta). Ao lado do ponteiro aparece o que vai acontecer

## Navegação

- **Esc** volta uma camada por vez: item único → modo foco → modo de seleção → seleção → **o lugar visitado antes** (uma tag aberta a partir de uma pasta volta para a pasta), até Todos os itens. O botão Voltar do mouse faz o mesmo
- **Setas / WASD**: na grade, o item ao lado e o de cima/baixo; no mosaico, o vizinho **na tela** (a coluna ao lado, na mesma altura), não a ordem da lista

## Modo de seleção

- Botão no topo ou tecla **X**. Clicar marca ou desmarca um item, sem perder os outros (Ctrl/Shift+clique continuam funcionando fora do modo)
- Só um clique no item desmarca: arrastar, clique direito, clique no vazio, importar e trocar de pasta não mexem nas marcas (dá para juntar itens de várias pastas)
- Na **grade**, arrastar desenha uma caixa que marca tudo o que toca (só adiciona); a galeria rola sozinha perto das bordas. No mosaico não há caixa
- Setas movem sem marcar; **Espaço** marca. Duplo clique não abre o item
- Barra embaixo: quantos estão marcados, selecionar tudo/nada, **Etiqueta…**, **Pasta…**, Favorito, mais ações (nota, rótulo, copiar, exportar), Lixeira e **Concluído** (os itens continuam selecionados)
- 7 cores (as do Effector). Subpastas sem cor própria usam um tom mais claro da cor da pasta-mãe

## Possíveis duplicatas

- Arquivos idênticos **são importados** (o app só avisa); quem decide é o usuário, nesta seção
- Grupos por semelhança visual: cada item tem uma "impressão" (cópia cinza de 64 px da miniatura, sem faixas/molduras lisas nas bordas), guardada só no índice local (`dup_prints`). Duas impressões são comparadas pelas bordas (dois hashes de diferença de 256 bits) no melhor alinhamento: com proporções diferentes, a mais larga é cortada na proporção da outra em 9 posições. Por comparar em cinza, uma cópia P&B de uma imagem colorida também casa. Num grupo, todos casam com todos (não encadeia)
- **Sensibilidade** no topo: Rigorosa (proporção até 4%, bordas até 7%), Normal (25%, 13%) ou Ampla (36%, 19%); fica guardada no computador. Botão para procurar de novo
- Num grupo com cópias coloridas e P&B, as P&B levam a etiqueta **P&B** e a "Melhor qualidade" é escolhida só entre as coloridas
- No mosaico: todos os grupos em linhas. Na imagem única: um grupo por vez, grande
- **Keep this one**: os outros vão para a Lixeira e o item mantido herda tags, pastas, maior nota, notas, link de origem, flag e rótulo
- **Not duplicates**: o par fica registrado no log (`x: "pair"`, campo `notDup`) e não é sugerido de novo

## Excluir

- Numa pasta: `Delete` tira o item **só daquela pasta**
- Numa tag: `Delete` remove **aquela tag**
- Em Todos os itens e demais vistas: `Delete` manda para a **Lixeira**
- Na imagem única, depois de excluir aparece o próximo item (ou o anterior, se era o último)
- `Ctrl/Cmd+Delete` manda para a Lixeira de qualquer lugar
- Esvaziar a Lixeira: clique direito na Lixeira ou botão no topo dela

## Barra de filtros

Combinação livre de filtros:

- Texto (nome, tags, notas, URL)
- Estrelas, escolhida/rejeitada, rótulo de cor
- Tags e pastas
- Tipo de arquivo (imagem, vídeo, GIF, formato)
- **Proporção**: retrato, paisagem, quadrado, panorâmica, ou faixa customizada
- Resolução
- **Aparência** (*Look*): **brilho**, **contraste de luz** (distância entre o L* mais escuro e o mais claro da miniatura, sem 0,05% de cada ponta, ao quadrado), **contraste de cor** (distância média em a*b* entre as cores da paleta, ponderada pelas partes; raiz de d/40) e **saturação** em faixas de 0 a 100 (dois controles; arrastar o meio move a faixa) e **cor** por matiz (faixa de arco-íris, tolerância em graus, quantidade na imagem); tudo se soma. Brilho = luminância média; saturação = croma médio dos pixels (raiz de C/40); cor = soma das partes da paleta com croma ≥ 12 dentro do matiz ± tolerância (qualquer quantidade = ≥ 0,4%). A paleta guarda as cores principais (≥ 2%) e até 3 destaques pequenos e vivos; itens analisados antes (sem `cv: 2`) são reanalisados uma vez a partir da miniatura
- **Cor exata**: seletor de cor próprio do app, tolerância e **quantidade** na imagem (qualquer, pouco 10%, algum 25%, metade 50%, maioria 75%), calculada pela paleta de cada item
- Data de importação e data de criação
- Site de origem
- Duração (vídeos)
- Câmera e lente (EXIF)

Uma combinação de filtros pode ser salva como **Pasta inteligente**.

## Cor

Cada item tem uma paleta extraída automaticamente (5 a 8 cores, com a porcentagem de cada uma). Funciona localmente e sem IA.

## Vídeos e GIFs

Preferência nas configurações:

- **Ao passar o mouse**: anima só no hover
- **Sempre em loop**: todos os visíveis tocam sozinhos, sem áudio

Só os itens visíveis na tela tocam, para manter o desempenho.

## Duplicatas

- **Idênticas** (mesmo conteúdo binário): detectadas na importação, e o app avisa
- **Quase iguais** (redimensionadas, recomprimidas, cortadas, com faixas, em P&B): sinalizadas para revisão em Possíveis duplicatas

## Segurança dos dados

- **Lixeira** com restauração
- **Backups automáticos** dos metadados
- Abrir o app nos dois computadores ao mesmo tempo **não pode corromper nada**

## Aparência

- Tema **escuro** (padrão), **claro** ou **seguir o sistema**, em Configurações
- Cinza-chumbo com destaque amarelo sólido (#FFBB00), visual flat como o Effector, sem degradês
- Ícones Phosphor (os mesmos do Effector)

## Atualizações

- O app verifica novas versões ao abrir e a cada hora (GitHub Releases) e oferece "Atualizar e reiniciar"

## Idioma

Interface em inglês. Tradução para português no futuro.

## Futuro (fora do escopo inicial)

- Busca por descrição e "imagens parecidas" com IA local
- Extensão de navegador
- Interface em português
