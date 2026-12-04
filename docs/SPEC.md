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

- **Mosaico** (estilo Pinterest): visualização principal
- **Imagem única**: um item em tela cheia, navegando com as setas
- Grade fixa e lista ficam **fora** do escopo (decisão do usuário)

## Entrada de conteúdo

- **Colar do clipboard** (Ctrl/Cmd+V): prioriza o arquivo ou a URL original; só cai para a imagem decodificada se não houver alternativa
- Botão **Importar** (arquivos e pastas)
- **Arrastar e soltar** arquivos e imagens do navegador
- A **URL de origem** é sempre guardada quando disponível
- **Originais nunca são alterados**: nem recomprimidos, nem redimensionados

## Saída de conteúdo

- Clique direito → **Copiar**: coloca a imagem no clipboard para colar em Canva, Docs, Figma etc.
- Clique direito → **Copiar arquivo**: copia o arquivo original (vídeos, GIFs animados)
- **Arrastar para fora** do app: leva o arquivo original para qualquer programa ou pasta
- Clique direito → **Mostrar no Explorer/Finder**, **Exportar**

## Marcações

- **Estrelas** de 1 a 5 (teclas 1–5, 0 remove)
- **Escolhida / Rejeitada** (teclas P / X, U remove)
- **Rótulos de cor** (vermelho, amarelo, verde, azul, roxo)
- **Tags**, **notas** e **URL de origem**

## Barra de filtros

Combinação livre de filtros:

- Texto (nome, tags, notas, URL)
- Estrelas, escolhida/rejeitada, rótulo de cor
- Tags e pastas
- Tipo de arquivo (imagem, vídeo, GIF, formato)
- **Proporção**: retrato, paisagem, quadrado, panorâmica, ou faixa customizada
- Resolução
- **Cor predominante**: famílias de cor, conta-gotas com tolerância, P&B, quente/fria, clara/escura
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
- **Quase iguais** (redimensionadas, recomprimidas): sinalizadas para revisão

## Segurança dos dados

- **Lixeira** com restauração
- **Backups automáticos** dos metadados
- Abrir o app nos dois computadores ao mesmo tempo **não pode corromper nada**

## Aparência

- Tema **escuro** (padrão), **claro** ou **seguir o sistema**, em Configurações
- Cinza-chumbo com detalhes em degradê dourado

## Idioma

Interface em inglês. Tradução para português no futuro.

## Futuro (fora do escopo inicial)

- Busca por descrição e "imagens parecidas" com IA local
- Extensão de navegador
- Interface em português
