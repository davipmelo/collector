# Changelog

Versions follow `MAJOR.MINOR.PATCH`.

## 0.3.2 — 2026-12-06

Possible Duplicates finds copies it used to miss, with a sensitivity you choose.

### New
- **Possible Duplicates finds more copies**: pictures with black bars or a frame around them, cropped ones, retouched ones and black-and-white copies of color pictures. Collector compares the shapes and edges in each picture, lining them up when one copy is cropped, instead of comparing whole pictures as they are.
- **Sensitivity**, at the top of Possible Duplicates: **Strict** (only the same picture at another size or in another format), **Normal** (also cropped, with bars, retouched or in black and white) or **Loose** (also more cropped or more changed copies; some may just look alike, and "Not duplicates" puts them aside for good). Each computer remembers its choice.
- **Look again**: the round-arrow button next to the sensitivity searches again right away. It turns while a search runs.
- In a group with color and black-and-white copies, the black-and-white ones are marked **B&W**, and **Best quality** goes to the largest color one.

The first search on each computer reads every thumbnail once (about half a minute for 2,000 items, in the background); after that a search takes about a second.

---

<!-- pt-BR -->
**Em português**

Possíveis duplicados acha cópias que antes ficavam de fora, com uma sensibilidade que você escolhe.

### Novidades
- **Possíveis duplicados acha mais cópias**: imagens com faixas pretas ou moldura em volta, cortadas, retocadas e cópias em preto e branco de imagens coloridas. O Collector compara as formas e os contornos de cada imagem, alinhando as duas quando uma cópia é cortada, em vez de comparar as imagens inteiras como estão.
- **Sensibilidade**, no topo de Possíveis duplicados: **Rigorosa** (só a mesma imagem em outro tamanho ou formato), **Normal** (também cortada, com faixas, retocada ou em preto e branco) ou **Ampla** (também cópias mais cortadas ou mais alteradas; algumas podem só ser parecidas, e "Não são duplicados" as tira de vez). Cada computador lembra da sua escolha.
- **Procurar de novo**: o botão com a seta redonda, ao lado da sensibilidade, procura de novo na hora. Ele gira enquanto a busca roda.
- Num grupo com cópias coloridas e em preto e branco, as preto e branco ganham a etiqueta **P&B**, e a **Melhor qualidade** vai para a maior colorida.

A primeira busca em cada computador lê todas as miniaturas uma vez (cerca de meio minuto para 2.000 itens, em segundo plano); depois disso uma busca leva cerca de um segundo.

## 0.3.1 — 2026-12-06

A selection mode, Esc that goes back, several folders and tags at once, and a Look filter for brightness, contrast, saturation and color.

### New
- **Selection mode**: the new button at the top of the gallery, or **X**. Each click marks or unmarks one item, and the others stay marked, so a slip of the mouse no longer loses a long selection. A bar along the bottom shows how many are marked and acts on all of them: **Tag…**, **Folder…**, Favorite, a menu with rating, color label, copy and export, and Trash. **Select all** marks everything shown, **Select none** clears the marks. **Done**, X or Esc leaves the mode; the items stay selected. Ctrl+click and Shift+click still work as before outside the mode.
  - Nothing else unmarks an item: not dragging, not a right-click, not a click on empty space, not adding new items. The marks even stay as you go from folder to folder, so you can gather items from several places and act on them all at once.
  - In the **grid**, press and drag to draw a box: everything it touches gets marked (a box only adds). The gallery scrolls on its own near the top and bottom edges. In the mosaic there is no box; there, dragging a marked item takes all the marked ones to a folder or tag.
  - The arrow keys move without marking; **Space** marks or unmarks. A double-click doesn't open the item while the mode is on.
- **Esc goes back** to where you were: open a tag from a folder and Esc returns to that folder (with the item you were on), then to wherever you came from before it, until All Items. As before, Esc first leaves the single view, focus mode and the selection. The mouse's Back button does the same.
- **Several folders and tags at once**: Ctrl+click (⌘-click on a Mac) in the left panel adds or removes a folder or tag, and Shift+click takes a run of them. The gallery shows the items in **any** of them; the **Any / All** buttons next to the item count switch to only the items that are in **all** of them (for example, "Cars" and "Akira").
- **Look** (the filter that was called Color) searches the picture itself, with sections that add up (dark *and* high-contrast *and* blue, for example). Each section shows what it's set to and has a × to reset it:
  - **Color**: a rainbow strip where you pick a hue, with a **Tolerance** (how far around it still counts, shown as a band on the strip) and the **Amount in the image** (any amount up to 100%). Both light up once a color is picked.
  - **Contrast**, with two sliders: **Lightness** (how far apart the darkest and lightest parts are) and **Color** (how far apart the colors are: a yellow poster with red letters has strong color contrast even if its lightness is even).
  - **Brightness** (dark to light) and **Saturation** (soft to vivid).
  - Brightness, Saturation and both contrasts are spans between two handles; drag the middle to move the whole span. Black, white and gray are found with Brightness and low Saturation.
  - Clicking a color in the right panel's palette sets this filter to find similar pictures. The old Tone buttons and color swatches are gone: the sliders cover them.
- **Shift moves** when you drag items from a folder onto another folder: they leave the open folder (without Shift they're added and stay where they were, as before). A label next to the pointer says what letting go will do ("Add to…", "Move to…", "Tag…"), and changes the moment you press Shift. Ctrl+Z undoes a move in one step.
- The right panel shows the **picture you're editing** at the top: small and whole, never cropped. With several items selected it shows a little stack of them with the count. A click opens the item large.
- The right panel's Information shows each picture's **brightness, saturation and both contrasts**, the values the Look filter uses.
- **Sharper palettes**: a small, vivid detail (a red button on a white page, say) now gets its own color in the palette, instead of being lost among the big areas, so the Color filter finds it too. **Lightness contrast** is the distance between the darkest and the lightest parts of the picture, measured on the thumbnail so a thin bright line (lightning on a black sky, a lit sign) counts, and **Saturation** looks at every pixel. Pictures already in the catalog are analyzed again once, in the background, from their thumbnails: the app stays usable meanwhile, and the results sync to your other computers, which don't redo the work.
- **The app reopens as you left it**: folders you opened (or closed) in the left panel, and the Smart Bins group, stay that way after closing and opening Collector. Each computer remembers its own, per catalog.

### Fixed
- **Possible Duplicates: "Best quality" was cut off, or missing**, next to a long name. It now sits on the picture's corner.
- **The arrow keys skipped columns in the mosaic.** Left and right now go to the item beside the current one, in the next column at the same height, instead of the next one in the list (which could be in any column).

---

<!-- pt-BR -->
**Em português**

Um modo de seleção, Esc que volta, várias pastas e etiquetas de uma vez, e um filtro Aparência com brilho, contraste, saturação e cor.

### Novidades
- **Modo de seleção**: o botão novo no topo da galeria, ou **X**. Cada clique marca ou desmarca um item, e os outros continuam marcados, então um deslize do mouse não perde mais uma seleção grande. Uma barra embaixo mostra quantos estão marcados e age em todos: **Etiqueta…**, **Pasta…**, Favorito, um menu com nota, rótulo de cor, copiar e exportar, e Lixeira. **Selecionar tudo** marca tudo o que está na tela, **Desmarcar tudo** limpa as marcas. **Concluído**, X ou Esc sai do modo; os itens continuam selecionados. Ctrl+clique e Shift+clique funcionam como antes fora do modo.
  - Nada mais desmarca um item: nem arrastar, nem clique direito, nem clique num espaço vazio, nem adicionar itens novos. As marcas continuam até quando você vai de uma pasta para outra, então dá para juntar itens de vários lugares e agir em todos de uma vez.
  - Na **grade**, clique e arraste para desenhar uma caixa: tudo o que ela toca fica marcado (a caixa só adiciona). A galeria rola sozinha perto das bordas de cima e de baixo. No mosaico não há caixa; lá, arrastar um item marcado leva todos os marcados para uma pasta ou etiqueta.
  - As setas andam sem marcar; **Espaço** marca ou desmarca. Duplo clique não abre o item enquanto o modo está ligado.
- **Esc volta** para onde você estava: abra uma etiqueta a partir de uma pasta e o Esc volta para essa pasta (no item em que você estava), depois para onde você estava antes dela, até Todos os itens. Como antes, o Esc primeiro sai do item único, do modo foco e da seleção. O botão Voltar do mouse faz o mesmo.
- **Várias pastas e etiquetas de uma vez**: Ctrl+clique (⌘-clique no Mac) no painel da esquerda soma ou tira uma pasta ou etiqueta, e Shift+clique pega uma sequência. A galeria mostra os itens de **qualquer** uma delas; os botões **Qualquer / Todas**, ao lado da contagem de itens, trocam para só os itens que estão em **todas** (por exemplo, "Carros" e "Akira").
- **Aparência** (o filtro que se chamava Cor) busca na própria imagem, com seções que se somam (escura *e* com muito contraste *e* azul, por exemplo). Cada seção mostra como está ajustada e tem um × para voltar ao padrão:
  - **Cor**: uma faixa de arco-íris onde você escolhe o matiz, com **Tolerância** (até onde ainda conta, mostrada como uma moldura na faixa) e **Quantidade na imagem** (de qualquer quantidade até 100%). Os dois acendem quando você escolhe uma cor.
  - **Contraste**, com dois controles: **Luz** (o quanto as partes mais escuras e as mais claras se afastam) e **Cor** (o quanto as cores se afastam: um cartaz amarelo com letras vermelhas tem contraste de cor alto mesmo com a luz por igual).
  - **Brilho** (escura a clara) e **Saturação** (suave a viva).
  - Brilho, Saturação e os dois contrastes são faixas entre dois controles; arraste o meio para mover a faixa inteira. Preto, branco e cinza se acham com o Brilho e pouca Saturação.
  - Clicar numa cor da paleta, no painel da direita, ajusta este filtro para achar imagens parecidas. Os antigos botões de Tom e as amostras de cor saíram: os controles cobrem tudo isso.
- **Shift move** quando você arrasta itens de uma pasta para outra: eles saem da pasta aberta (sem Shift eles são adicionados e continuam onde estavam, como antes). Uma etiqueta ao lado do ponteiro diz o que vai acontecer ao soltar ("Adicionar a…", "Mover para…", "Etiquetar…") e muda na hora em que você aperta o Shift. Ctrl+Z desfaz uma movida de uma vez.
- O painel da direita mostra a **imagem que você está editando** no topo: pequena e inteira, sem corte. Com vários itens selecionados, mostra uma pilhinha deles com a contagem. Um clique abre o item grande.
- As Informações do painel da direita mostram o **brilho, a saturação e os dois contrastes** de cada imagem, os valores que o filtro Aparência usa.
- **Paletas mais certeiras**: um detalhe pequeno e vivo (um botão vermelho numa página branca, por exemplo) agora ganha sua própria cor na paleta, em vez de se perder entre as áreas grandes, e o filtro de Cor também o encontra. O **Contraste de luz** é a distância entre as partes mais escuras e as mais claras da imagem, medida na miniatura para que uma linha fina e clara (um raio num céu preto, um letreiro aceso) conte, e a **Saturação** olha cada pixel. As imagens que já estão no catálogo são analisadas de novo uma vez, em segundo plano, a partir das miniaturas: o programa continua usável enquanto isso, e o resultado vai para os seus outros computadores, que não refazem o trabalho.
- **O programa abre como você deixou**: as pastas que você abriu (ou fechou) no painel da esquerda, e o grupo de pastas inteligentes, continuam assim depois de fechar e abrir o Collector. Cada computador lembra do seu, por catálogo.

### Correções
- **Possíveis duplicatas: "Melhor qualidade" aparecia cortado, ou nem aparecia**, ao lado de um nome comprido. Agora fica no canto da imagem.
- **As setas pulavam colunas no mosaico.** Esquerda e direita agora vão para o item ao lado, na coluna vizinha e na mesma altura, em vez do próximo da lista (que podia estar em qualquer coluna).

## 0.3.0 — 2026-12-06

Find a larger version of a picture, save YouTube videos and texts, and a grid that no longer shakes.

### New
- **Search by image**: under **Source**, in the right panel, with one item selected: **Google Lens**, **Bing**, **Yandex** and **TinEye**. Collector sends a smaller copy of the picture to the site and opens the results in your browser, ready (for Google Lens, your browser sends it: Google only shows results to whoever sent the picture). TinEye lists the largest copies first. If a site doesn't take the picture, it's copied and the site opens, to paste it there with Ctrl+V (⌘V).
- **Replace with larger version**, right below: choose a file, or paste an image you copied in the browser. The new picture takes the old one's place and keeps everything: name, tags, folders, stars, favorite, color label, notes, source, date added and folder covers. The old file goes to the Trash, so nothing is lost, and Ctrl+Z puts everything back. If the new picture isn't larger, Collector asks first.
- **YouTube videos**: paste (or drop) a YouTube link and it becomes an item with the video's thumbnail and title, like a picture. Nothing is downloaded. In the single view the video plays in YouTube's player (it needs the internet). The thumbnail is kept, so the grid and the mosaic show it offline too. Watch, youtu.be, Shorts and live links all work.
- **Texts**: paste any text that isn't a link (a quote, a prompt, an idea) and it becomes a card in the gallery, with tags, folders, stars and everything else. In the mosaic the card is just as tall as its text; in the grid it's a square like the rest. In the single view it's shown large and you can edit it; it's saved as you type. **New Text** in the gallery's right-click menu starts an empty one. Text dropped from another app also becomes a card. Copy (Ctrl+C) copies the text; dragging it out gives a .txt file.
- The **Type** filter, Smart Bins and the catalog overview know the two new types: **YouTube** and **Texts**. The search box also finds words inside texts.

### Fixed
- **The grid shook at the smallest thumbnail size** in some folders: when the grid was just about as tall as the window, the scrollbar came and went every frame, and every square moved with it. The gallery now always keeps room for the scrollbar.
- **Dragging many items no longer freezes the app.** Dragging onto a folder, a tag or Favorites is now Collector's own drag: it starts at once, however many items are selected, and copies nothing. Only when the pointer reaches the edge of the window does it become a drag of files, to Explorer, Finder or another app, and only then are the originals copied (without freezing the window meanwhile). Esc cancels a drag.

### Compatibility
- Update every computer that opens the catalog: older versions show texts as broken pictures and YouTube items as plain pictures.
- The catalog's index is rebuilt once when 0.3.0 first opens it (it may take a moment on a large catalog).

---

<!-- pt-BR -->
**Em português**

Encontre uma versão maior de uma imagem, guarde vídeos do YouTube e textos, e uma grade que não treme mais.

### Novidades
- **Buscar por imagem**: em **Origem**, no painel da direita, com um item selecionado: **Google Lens**, **Bing**, **Yandex** e **TinEye**. O Collector envia uma cópia menor da imagem para o site e abre os resultados no seu navegador, já prontos (no Google Lens quem envia é o seu navegador: o Google só mostra os resultados para quem enviou a imagem). O TinEye mostra as maiores cópias primeiro. Se um site não aceitar a imagem, ela é copiada e o site abre, para você colar lá com Ctrl+V (⌘V).
- **Trocar por versão maior**, logo abaixo: escolha um arquivo, ou cole uma imagem que você copiou no navegador. A imagem nova fica no lugar da antiga e mantém tudo: nome, etiquetas, pastas, estrelas, favorito, rótulo de cor, notas, origem, data em que foi adicionada e capas de pastas. O arquivo antigo vai para a Lixeira, então nada se perde, e Ctrl+Z volta tudo. Se a imagem nova não for maior, o Collector pergunta antes.
- **Vídeos do YouTube**: cole (ou arraste) um link do YouTube e ele vira um item com a miniatura e o título do vídeo, como uma imagem. Nada é baixado. No item único, o vídeo toca no player do YouTube (precisa de internet). A miniatura fica guardada, então a grade e o mosaico a mostram mesmo sem internet. Funcionam links normais, youtu.be, Shorts e lives.
- **Textos**: cole qualquer texto que não seja um link (uma citação, um prompt, uma ideia) e ele vira um cartão na galeria, com etiquetas, pastas, estrelas e todo o resto. No mosaico o cartão tem só a altura do texto; na grade ele é quadrado como os outros. No item único ele aparece grande e dá para editar; é salvo enquanto você digita. **Novo texto**, no menu do botão direito da galeria, começa um vazio. Texto arrastado de outro programa também vira cartão. Copiar (Ctrl+C) copia o texto; arrastar para fora gera um arquivo .txt.
- O filtro **Tipo**, as pastas inteligentes e o resumo do catálogo conhecem os dois tipos novos: **YouTube** e **Textos**. A busca também encontra palavras dentro dos textos.

### Correções
- **A grade tremia no menor tamanho de miniatura** em algumas pastas: quando a grade ficava quase da altura da janela, a barra de rolagem aparecia e sumia a cada quadro, e todos os quadrados se mexiam junto. Agora a galeria sempre reserva o espaço da barra.
- **Arrastar muitos itens não trava mais o programa.** Arrastar para uma pasta, uma etiqueta ou Favoritos agora é um arrasto do próprio Collector: começa na hora, não importa quantos itens estejam selecionados, e não copia nada. Só quando o ponteiro chega na borda da janela ele vira um arrasto de arquivos, para o Explorer, o Finder ou outro programa, e só então os originais são copiados (sem travar a janela enquanto isso). Esc cancela o arrasto.

### Compatibilidade
- Atualize todos os computadores que abrem o catálogo: versões anteriores mostram os textos como imagens quebradas e os itens do YouTube como imagens comuns.
- O índice do catálogo é refeito uma vez quando a 0.3.0 o abre pela primeira vez (pode levar um momento num catálogo grande).

## 0.2.3 — 2026-12-06

Shorter tag lists, folder counts that add up, and G for the grid.

### Changed
- **The Tags filter only offers the tags of where you are.** Inside a folder, a smart bin, Favorites, Recently Added or any other place in the left panel, the Tags menu lists only the tags that items there actually have, with how many items have each one there. A "Sport" tag no longer shows up in a folder of corporate portraits.
  - It follows the place, not the other filters: choosing a rating or a type doesn't make tags come and go.
  - In a folder, "Folders with subfolders" (Settings › General) decides whether the subfolders' tags count too, as it does for the gallery.
  - A tag you already checked stays in the list, even if the place has none of it, so you can uncheck it.
  - In All Items the list has every tag, as before. The Tags list in the left panel is unchanged.
- **Folder counts with subfolders**: a collapsed folder shows how many items are in it and in all its subfolders together (an item in more than one of them counts once). Opened, each folder shows only its own items, each subfolder its own, and a folder with no items of its own shows no number instead of 0. This is the same whatever "Folders with subfolders" is set to.
- **G opens the grid** instead of the mosaic. The mosaic has no shortcut for now (its button is still at the top). The welcome guide's shortcuts page says so too.
- **Computers in the catalog overview** show only the time ("22 min ago"), without the word "changed", to save room.

---

<!-- pt-BR -->
**Em português**

Listas de etiquetas mais curtas, contagem das pastas que faz sentido e G para a grade.

### Mudanças
- **O filtro de etiquetas só mostra as etiquetas de onde você está.** Dentro de uma pasta, uma pasta inteligente, Favoritos, Adicionados recentemente ou qualquer outro lugar do painel esquerdo, o menu Etiquetas lista só as etiquetas que os itens dali têm, com quantos itens têm cada uma ali. Uma etiqueta "Sport" não aparece mais numa pasta de retratos corporativos.
  - Ele segue o lugar, não os outros filtros: escolher uma avaliação ou um tipo não faz etiquetas sumirem e aparecerem.
  - Numa pasta, a opção "Pastas com subpastas" (Configurações › Geral) decide se as etiquetas das subpastas também contam, como já acontece na galeria.
  - Uma etiqueta que você já marcou continua na lista, mesmo que o lugar não tenha nenhum item com ela, para você poder desmarcar.
  - Em Todos os itens a lista tem todas as etiquetas, como antes. A lista de etiquetas do painel esquerdo não muda.
- **Contagem das pastas com subpastas**: uma pasta recolhida mostra quantos itens há nela e em todas as subpastas juntas (um item que está em mais de uma conta uma vez só). Aberta, cada pasta mostra só os próprios itens, cada subpasta mostra os seus, e uma pasta sem itens próprios não mostra número em vez de 0. Isso vale qualquer que seja a opção "Pastas com subpastas".
- **G abre a grade** em vez do mosaico. O mosaico fica sem atalho por enquanto (o botão dele continua lá em cima). A página de atalhos do guia de boas-vindas também foi atualizada.
- **Os computadores no resumo do catálogo** mostram só o tempo ("há 22 min"), sem a palavra "alterado", para economizar espaço.

## 0.2.2 — 2026-12-05

Collector now speaks Portuguese, gets three new themes, a welcome guide and a new update window, plus a round of polish and fixes.

### New
- **Português (Brasil)**: every part of the app is translated: menus, buttons, the left and right panels, the filter bar, Smart Bin rules, dialogs, messages, undo/redo, Settings, the start screen and the update window. Dates and numbers follow the language too (05/12/2026, 1.144).
  - Settings › General › **Language**: **Match system** (the default: Portuguese when your computer is in Portuguese, English otherwise), **English** or **Português (Brasil)**. The window changes language at once, no restart needed.
  - Some names in Portuguese: Catálogo, Pastas, Pastas inteligentes (Smart Bins), Etiquetas (Tags), Favoritos, Lixeira (Trash), Mosaico, Grade, Item único, Rótulo de cor (Color label), Capturar quadro (Capture frame), Possíveis duplicados.
- **Welcome guide**: six short pages, with ← → to move between them:
  1. what Collector is (full resolution, your files stay on your computer);
  2. catalogs (the .library folder, having more than one, the catalog menu);
  3. bringing things in (dragging files and folders, pasting, Import, dropping onto folders, tags and Favorites, duplicates);
  4. organizing and finding (tags, folders, Smart Bins, favorites, stars, color labels, the filter bar);
  5. syncing with Google Drive, step by step, including how to make the catalog available offline on Windows and macOS;
  6. handy shortcuts.

  It opens by itself once (also for those who already use Collector), and again any time from Settings › General › **Open the guide**, or **How it works** on the start screen.
- **New special themes**:
  - **Typewriter**: a light theme of cream paper and red ink, all in a typewriter typeface (Courier Prime).
  - **Blueprint**: technical-drawing blue with a fine grid behind the left panel and a technical typeface (Space Grotesk).
  - **Noir**: pure black and white, with classic serif titles (Playfair Display).

  They replace **Amber**: if you were using Amber, Collector switches to Dark. Hacker, Darkroom and Synthwave stay.
- **One theme menu**: Settings › General › **Theme** is now a single menu with **Standard** (Dark, Light, Match system) and **Special** (Typewriter, Noir, Blueprint, Hacker, Darkroom, Synthwave), each with a small color sample.
- **New update window**: instead of the small card in the corner, a new version is announced in a window in the middle of the screen, over the darkened and blurred app (like Settings), with everything that changed, in your language. It appears from the next update on: this one is still announced by the old card.
- **Capture frame is a camera button** in the single view's video bar, next to full screen, instead of a separate button over the video. **C** still captures the frame.

### Changed
- **Hover explanations** (tooltips) are drawn by the app in the theme's colors and typeface instead of the system's yellow-white boxes. They wait a little longer before showing, so they don't pop up while the mouse just passes by; once one has shown, the next ones show at once. In the left panel they open to the side.
- **The video bar moves smoothly** while the video plays, instead of jumping a step at a time.
- **Sliders with steps** (thumbnail size, Settings, color tolerance): only the selected step is lit, the other dots stay off.
- The sort menu no longer has Ascending/Descending rows: the arrow button next to it reverses the order.
- **Clear filters** in "Nothing matches" is red, like Clear in the filter bar.
- Menus inside Settings (such as Theme) open upward or scroll when there isn't room below, instead of being cut off.

### Fixed
- **Grid and mosaic thumbnails could stay as dark squares** until the mouse went over them, mostly with catalogs in Google Drive. The thumbnail had arrived but the window didn't draw it; now it's drawn as soon as it arrives.
- **The same computer could show up twice** under "Synced on … computers". When Collector started over without its settings, the computer got a new id and the old one stayed in the catalog. Now:
  - computers with the same name are a single row, with the most recent change (and "this computer" when one of them is this one), and the count only counts each once;
  - renaming that row renames all its ids, so the old one doesn't come back under the old name;
  - Collector tries again when its settings file can't be read for a moment (another copy of Collector saving it, an antivirus), and keeps the id even if the file is damaged, instead of making up a new one.

### Compatibility
- Nothing changes in the catalog: older versions keep opening it normally.
- The language and the welcome guide are remembered on each computer.

---

<!-- pt-BR -->
**Em português**

O Collector agora fala português, ganha três temas novos, um guia de boas-vindas e uma nova janela de atualização, além de vários ajustes e correções.

### Novidades
- **Português (Brasil)**: todas as partes do app estão traduzidas: menus, botões, os painéis da esquerda e da direita, a barra de filtros, as regras das pastas inteligentes, diálogos, mensagens, desfazer/refazer, Configurações, a tela inicial e a janela de atualização. Datas e números também seguem o idioma (05/12/2026, 1.144).
  - Configurações › Geral › **Idioma**: **Seguir o sistema** (o padrão: português quando o computador está em português, inglês nos outros casos), **English** ou **Português (Brasil)**. A janela troca de idioma na hora, sem reiniciar.
  - Alguns nomes em português: Catálogo, Pastas, Pastas inteligentes (Smart Bins), Etiquetas (Tags), Favoritos, Lixeira, Mosaico, Grade, Item único, Rótulo de cor, Capturar quadro, Possíveis duplicados.
- **Guia de boas-vindas**: seis páginas curtas, com ← → para passar de uma para outra:
  1. o que é o Collector (resolução original, seus arquivos ficam no seu computador);
  2. catálogos (a pasta .library, ter mais de um, o menu do catálogo);
  3. como trazer arquivos (arrastar arquivos e pastas, colar, Importar, soltar sobre pastas, etiquetas e Favoritos, duplicados);
  4. como organizar e encontrar (etiquetas, pastas, pastas inteligentes, favoritos, estrelas, rótulos de cor, a barra de filtros);
  5. sincronização pelo Google Drive, passo a passo, incluindo como deixar o catálogo disponível offline no Windows e no macOS;
  6. atalhos úteis.

  Ele abre sozinho uma vez (também para quem já usa o Collector) e pode ser aberto de novo quando quiser em Configurações › Geral › **Abrir o guia**, ou em **Como funciona**, na tela inicial.
- **Novos temas especiais**:
  - **Typewriter**: um tema claro de papel creme e tinta vermelha, todo numa fonte de máquina de escrever (Courier Prime).
  - **Blueprint**: azul de desenho técnico, com uma grade fina atrás do painel esquerdo e uma fonte técnica (Space Grotesk).
  - **Noir**: preto e branco puros, com títulos em serifa clássica (Playfair Display).

  Eles substituem o **Amber**: quem usava o Amber passa para o Escuro. Hacker, Darkroom e Synthwave continuam.
- **Um só menu de temas**: Configurações › Geral › **Tema** agora é um menu único com **Padrão** (Escuro, Claro, Seguir o sistema) e **Especiais** (Typewriter, Noir, Blueprint, Hacker, Darkroom, Synthwave), cada um com uma pequena amostra de cor.
- **Nova janela de atualização**: em vez do cartãozinho no canto, uma nova versão aparece numa janela no meio da tela, sobre o app escurecido e desfocado (como as Configurações), com tudo o que mudou, no seu idioma. Ela aparece a partir da próxima atualização: esta ainda é anunciada pelo cartão antigo.
- **Capturar quadro virou um botão de câmera** na barra do vídeo no item único, ao lado da tela cheia, em vez de um botão separado sobre o vídeo. O **C** continua capturando o quadro.

### Mudanças
- **As explicações ao passar o mouse** são desenhadas pelo app, nas cores e na fonte do tema, em vez das caixinhas do sistema. Elas esperam um pouco mais para aparecer, para não pularem quando o mouse só está passando; depois que uma aparece, as próximas aparecem na hora. No painel esquerdo elas abrem para o lado.
- **A barra do vídeo anda de forma contínua** durante a reprodução, em vez de pular de pouco em pouco.
- **Controles deslizantes com etapas** (tamanho das miniaturas, Configurações, tolerância de cor): só a etapa escolhida fica acesa, os outros pontos ficam apagados.
- O menu de ordenação não tem mais as linhas Crescente/Decrescente: o botão de seta ao lado inverte a ordem.
- **Limpar filtros** em "Nada corresponde" é vermelho, como o Limpar da barra de filtros.
- Os menus dentro das Configurações (como Tema) abrem para cima ou rolam quando não há espaço embaixo, em vez de ficarem cortados.

### Correções
- **Miniaturas da grade e do mosaico podiam ficar como quadrados escuros** até o mouse passar por cima, principalmente com catálogos no Google Drive. A miniatura já tinha chegado, mas a janela não a desenhava; agora ela aparece assim que chega.
- **O mesmo computador podia aparecer duas vezes** em "Sincronizado em … computadores". Quando o Collector recomeçava sem as configurações, o computador ganhava um novo ID e o antigo continuava no catálogo. Agora:
  - computadores com o mesmo nome são uma linha só, com a alteração mais recente (e "este computador" quando um deles é este), e a contagem conta cada um uma vez;
  - renomear essa linha renomeia todos os IDs dela, para o antigo não voltar com o nome velho;
  - o Collector tenta de novo quando não consegue ler o arquivo de configurações por um instante (outra cópia do Collector salvando, um antivírus) e mantém o ID mesmo se o arquivo estiver danificado, em vez de inventar um novo.

### Compatibilidade
- Nada muda no catálogo: versões anteriores continuam abrindo normalmente.
- O idioma e o guia de boas-vindas ficam guardados em cada computador.

## 0.2.1 — 2026-12-05

### Fixed
- **A new (empty) catalog left the window blank**, with only a yellow dot, and it stayed that way every time Collector opened. The empty bar in the catalog overview on the right covered the whole window. Catalogs with items were not affected, and nothing in any catalog was lost.

### Changed
- If drawing the window ever fails, Collector now shows what went wrong with **Try again** and **Close catalog** buttons instead of an empty window.

## 0.2.0 — 2026-12-05

A big one: Smart Bins, a square grid view, special themes, a new filter bar and a lot of polish.

### New
- **Smart Bins**: folders that fill themselves. Click **+** next to Folders and choose **Smart Bin**, then add rules: tags, folder, favorite, rating, color label, colors in the image, type (image, GIF, video), file extension, orientation, width, height, file size, date added, date created and name. Show items that match **all** the rules or **any** of them. The editor shows how many items match, with a preview, while you change the rules (⌘Enter / Ctrl+Enter saves). Smart Bins sit in a **Smart Bins** folder at the top of Folders, which shows up as soon as there is one. Double-click a Smart Bin (or right-click → Edit Rules…) to change it; right-click also has Rename…, Duplicate and Delete. They sync to your other computers like folders.
- **Smart Bins in the right panel work like folders**: cover (with **Set as Smart Bin Cover** in the right-click menu, and Edit to move and zoom it), color, notes, the rules written out with an **Edit rules…** button, item count, total size, creation date and **Export smart bin as ZIP**.
- **Grid view**: a third view next to the mosaic and the single item, with every item in a square, cropped to fill it. **J** shows or hides information under each square. With information on, what it shows depends on the thumbnail size:
  - small: name, dimensions, stars and how many tags;
  - medium: name, file type, dimensions, file size, stars and how many tags;
  - large: name, file type, dimensions, aspect ratio, file size, stars, date added and the tags themselves.
- **Move between items with the keyboard everywhere**: in the grid and the mosaic, **↑/↓** (or **W/S**) go to the item right above or below, and **←/→** (or **A/D**) to the previous and next. Shift extends the selection.
- **Special themes**: Settings → General → **Special themes**: **Hacker** (black, phosphor green, monospaced), **Amber** (an old amber terminal, monospaced), **Darkroom** (almost black, with a single red safelight accent so only the pictures show) and **Synthwave** (night purple with neon pink). Pick Dark, Light or Match system to go back.
- **Computer names**: each computer that syncs a catalog now has a name, starting with the one the system gives it. Rename it in the right panel's catalog overview (the pencil, or double-click). Names sync, so every computer shows the same ones. Computers still on an older version show as "Computer" plus an id until they update.
- **Drag items onto a tag or onto Favorites** in the left sidebar to tag them or mark them as favorites, like dropping them on a folder. Files dragged in from outside the app and dropped on a tag or on Favorites are imported with that tag or as favorites.
- **Single view zoom from the mouse**: **double-click** switches between Fit and 100%. **Hold Space and drag** to move around. **Hold Alt (⌘ on macOS) and drag** to zoom: up or right zooms in, down or left zooms out, around the point you clicked. A plain click or drag does nothing.
- **Narrow windows**: the full layout is kept down to a narrower width; below that, the side panels hide by themselves (like focus mode) and the top bar and the filter bar get compact step by step. The panel buttons still open a panel over the gallery; it closes again when you click outside it or press Esc.
- **The window title** shows the version and the open catalog, for example "Collector 0.2.0 — Default 1.0" (Windows shows it in the title bar).
- **Explanations on hover** for All Items, Recently Added (items added in the last 7 days), Favorites, Uncategorized, Untagged and Possible Duplicates.
- **A safety net for updates**: if an update is downloaded but Collector opens again still on the older version (an antivirus or Windows stopped the installer, for example), a card says so and offers to download the installer from GitHub or to try again.

### Changed
- **New filter bar**: the search box takes all the free space, the filter buttons never change size (an active filter only turns its button yellow; hover it to see what it filters by) and **Clear** is always at the end: greyed out when there is nothing to clear, red when there is. Nothing moves when you filter. When the window is narrow the buttons show only their icons instead of wrapping onto a second line.
- **Tags filter menu**: when tags are checked, a **Filtering by** section at the top lists them (with an × on each and **Clear tags**) and says whether items need any or all of them. Checked options stand out in the Label and Type menus too.
- **Add Tag… works like the tag box in the right panel**: it is the same control, with live search, suggestions ranked by how well they match and how much they are used, ↑/↓, Enter, Tab and commas.
- **Aspect ratios read better**: in whole numbers when they are simple (4:5, 16:9, 3:2), the common ratio when a picture is within 1% of it, "≈" when it is close (≈ 1:1), and film formats by their usual name (2.35:1, 1.85:1, 2.39:1). A tall picture never reads as 0.75:1 any more.
- **Video thumbnails no longer come out black**: Collector looks at several moments of the video and uses the first that isn't black or faded. The colors in the right panel and the color search come from all those moments, not from a single frame. Videos already in your catalogs are redone once, by themselves.
- **View buttons**: Mosaic, Grid and Single item, in that order. The mosaic has a new icon; the old one is now the grid's. **G** opens the mosaic; the grid has no shortcut for now.
- Smart Bin icons are grey folders, like the others.
- The rule editor's menus are drawn in the app's theme (the system's list ignored it on Windows), with group titles in yellow.
- The Collector name and icon at the top left sit halfway between the top of the window and All Items.
- **Empty Trash** is red, so it's easy to spot.
- The app icon at the top left follows the theme's accent color.
- Yellow is now kept for what really needs attention (fewer yellow backgrounds).

### Fixed
- **Dragging items out of Collector gave them the name original.jpg.** They now come out with their real names, as copies, so editing a dragged file can never change the original in the catalog.
- **Add Tag… showed no suggestions on Windows**: a style shared with another dialog hid the list.

### Compatibility
- The first time a catalog is opened in 0.2.0 its local index is rebuilt from the catalog (quick, nothing is lost).
- Older versions ignore Smart Bins and computer names: they keep working with everything else in the catalog.

## 0.1.3 — 2026-12-04

### New
- **Favorites**: a red heart replaces the flags. **P** adds the selected items to favorites, **U** removes them. Click the heart in the right panel to toggle it. **Favorites** is also in the left sidebar, with its count, and in the filter bar as a one-click on/off filter.
- **Catalogs** (what used to be called the library): click the Collector icon or name at the top left for the catalog menu: New Catalog…, Open Catalog… (⌘O / Ctrl+O), Open Recent (the last 10 catalogs opened on this computer), Show in Finder/Explorer, Rename Catalog…, Close Catalog, Settings… (⌘, / Ctrl+,) and Check for Updates…. The welcome screen also lists recent catalogs.
- **Catalog overview**: with nothing selected, the right panel shows the catalog's name, where it lives (Google Drive, iCloud, Dropbox, OneDrive or this computer), totals (items, size, folders, tags), a bar with the mix of images, GIFs and videos, favorites, items not in a folder, items without tags, the Trash, ratings, how much was added this week and month, when the catalog was created and which computers sync it. Click a row to go to those items.
- **Resizable side panels**: drag the inner edge of either panel. Double-click the edge to go back to the default width. Each computer keeps its own widths.
- **Hidden panels come out at the window edges**: when Tab (or F) hides the panels, touch the left or right edge of the window to bring that panel out over the content, and move back toward the middle to put it away. In focus mode (F) the top edge brings out the top bar and the filter bar.
- **Google Drive offline check**: when a catalog is in Google Drive and some of its files are only in the cloud on this computer, Collector says so and explains how to make the folder available offline (with a button that shows the folder). "Don't warn again" turns it off for that catalog. On Windows this depends on what Drive reports about its files.
- **A and D** go to the previous and next item in the single view, like ← and →.
- **Possible Duplicates shows how many groups it found**, next to its name in the sidebar. The search runs by itself in the background when items are added, removed or analyzed.
- **Undo and redo**: ⌘Z / Ctrl+Z undoes the last change (ratings, favorites, color labels, tags, folders, names, notes, moving to the Trash, imports, folder changes, keeping one of a set of duplicates…) and ⇧⌘Z / Ctrl+Y redoes it. A message says what was undone. Undoing is synced like any other change. Deleting permanently and emptying the Trash still can't be undone (they ask first).
- **Richer right-click menu** for one or many items, in the mosaic and in the single view: Open, **Add to Folder** (a new folder with the selection, or any folder, ticked if the items are already in it), Remove from the current folder, Add Tag…, Add to/Remove from Favorites, Rating, Color Label, Set as Folder Cover, Copy Image, Copy File, Show in Finder/Explorer, Open Source Link, Export as ZIP and Move to Trash.
- **Add Tag… searches your tags as you type**: matching tags show under the field (those starting with what you typed first). Click one, or pick it with ↑/↓ and Enter, or press Tab for the first one. A name typed in another case ("chuva" for "Chuva") goes to the existing tag instead of making a new one. Several tags can be added at once, separated by commas.
- Right-clicking the empty space around the picture in the single view gives the background options (like the mosaic's background), including the white background.
- **Videos in the single view can start muted**: Settings → Video & GIF.
- The single view's video has its own control bar: play/pause, position, time, volume, mute and full screen. The volume and mute are remembered from one video to the next.

### Changed
- **Possible Duplicates is much stricter.** Two items now count as possible duplicates only if they are the same kind (a video only matches a video), have the same proportions, the same overall brightness, and a close match in a much finer comparison of the two pictures (8 times more detail than before). Items in a group must all match each other, not just one of them. Before, a portrait and a landscape photo with a similar layout could show up as duplicates.
- **Going back from the single view to the mosaic is instant**: the mosaic stays ready underneath instead of being built again, and keeps its scroll position. Its videos stop while the single view is open.
- **Faster everywhere**: thumbnails are kept in memory once loaded, so switching folders, tags or views, scrolling back and returning from another screen show them at once instead of reading them from disk (or Google Drive) again. Thumbnails near the screen load first and the rest of the list follows when the app is idle. Animated GIFs near the screen are kept in memory too. Collector uses more memory for this (at most about 770 MB of thumbnails).
- **Each folder, tag and list remembers where it was scrolled**, so coming back to it lands at the same place.
- In the single view, the next and previous images are loaded in advance, so moving with ←/→ or A/D shows them at once.
- The side panels stay ready while hidden (Tab, F), so they come back instantly.
- **Settings redone**: a wider, compact window with sections on the left (General, Gallery, Video & GIF, Catalog, Updates & About) and one row per setting.
- **Esc goes back one step wherever it makes sense**: it closes a menu, a dialog or Settings first; then leaves the single view; then turns focus mode off; then clears the selection; then, inside a folder, a tag or another list, goes back to All Items. Esc in a text field leaves the field. Esc never clears the filters.
- Clicking a color in the right panel while in the single view goes back to the mosaic with that color search.
- **Light theme**: darker text and clearer contrast throughout; a few controls that were nearly invisible on light backgrounds (scroll bars, the cover editor's buttons, small buttons on tags) are readable now.
- The sort menu just says Ascending and Descending.
- The cover editor's controls are smaller and always fit, however narrow the right panel is.
- No more shadow around images and videos in the single view.
- The picture that follows the pointer while dragging items out is much smaller. On macOS it no longer adds its own count badge (macOS shows one already).
- Tags on an item in the right panel are grey instead of yellow.
- "Library" is now called **catalog** everywhere in the app. The folder on disk keeps its `.library` ending, so existing catalogs open as before.

### Removed
- **Reject** (the X key and the Reject button) and the flag filter. Items marked as rejected before are now unmarked: nothing is deleted or hidden.
- The faded look of rejected items in the mosaic.

### Fixed
- **Changing the volume of a video in the single view made it stutter.** The built-in video controls of macOS froze the page for about 0.2 s while the volume was dragged. Collector now uses its own controls, which change the volume without any pause.
- **Dragging items inside the window could import them again as copies.** The app forgot too early that the drag came from itself, so dropping the items back in the window treated them as new files. Dragging items onto a folder in the sidebar files them there; dropping them anywhere else in the window does nothing.
- **A tall image used as a folder cover could not be moved up or down**: only its top showed and dragging did nothing. It now fills the frame and can be moved to show any part.
- Pressing Esc to close a right-click menu also cleared the selection.

## 0.1.2 — 2026-12-04

### New
- **Zoom the mosaic from the mouse**: ⌘ + scroll on macOS, Alt + scroll on Windows. Scroll up for bigger thumbnails, down for smaller. The spot under the mouse stays in place.
- **Folders can include their subfolders**: Settings → Folders with subfolders → "Include subfolders". A folder then also shows everything in its subfolders, at any depth, each item once. The counts in the sidebar still count each folder on its own.
- **Edit the folder cover**: hover the cover and click **Edit**. Drag to move it and scroll (or use the slider) to zoom, then **Save** or **Cancel**. Enter saves, Esc cancels. Reset centers it again.
- **Hold Space and drag** to look around a zoomed image in the single view.
- Space plays and pauses a video in the single view.
- Release notes: every release on GitHub (and the update prompt in the app) now lists everything that was added, changed, removed and fixed.

### Changed
- **Single view zoom**: ⌘ + scroll on macOS, Alt + scroll on Windows. The scroll wheel alone no longer zooms. The image always stays centered and can only be moved where it is larger than the window, so it never drifts off.
- **Dragging items out** shows a small picture (at most 140 px) instead of the full thumbnail that covered the window. Several items show as a stack with the number of items.
- The **filter bar is always visible** in the mosaic (it hides in Focus mode, F).
- **Import and Export** swapped places in the top bar: Import first, then Export.
- **Thin** space between items is 6 px instead of 3 px.
- Videos and GIFs in the mosaic **loop on their own by default** (Settings → Video & GIF playback). Only the ones actually on screen play, and they pause while the window is hidden, to keep the app light.
- **Space no longer opens or closes the single view, and neither does Enter**. Use **E** (single item) and **G** (mosaic), as in Lightroom. Double-click and Esc still work.

### Removed
- The **Filters** button in the top bar (the filter bar no longer hides).

### Fixed
- **The app closed unexpectedly on macOS**, above all around videos. When a video stopped loading (scrolling past it, switching items, using the player), macOS raised an error that the app was built to survive but could not, because of how the app was compiled. The app now survives it on every system. Any other unexpected error is written to a log file instead of closing the app.
- Two other cases that could close the app: copying images from a web page whose HTML has certain accented capital letters, and dropping files with such letters in their name.
- **Videos in the single view were too big** in some windows, hiding the player controls at the bottom. They now always fit, controls included.
- **Videos in the mosaic froze** now and then even with looping on. A frozen video is detected and restarted on its own.
- With both side panels hidden (Tab), the macOS window buttons (red, yellow, green) covered the top bar. The top bar now leaves room for them, and Focus mode keeps a strip free at the top.

## 0.1.1 — 2026-12-04

### New
- **Possible Duplicates, rebuilt.** In the mosaic view every group is a row showing which items belong together, with size, resolution, format and date, and a "Best quality" mark. In the single view you compare one group at a time, large, with arrows to move between groups.
  - **Keep this one**: the others go to Trash, and the item you keep takes over their tags, folders, highest rating, notes, source link, flag and color label.
  - **Not duplicates**: the group leaves the list and is never suggested again (synced to your other computers).
- **Identical files are imported** instead of skipped. Collector tells you, and they show up in Possible Duplicates for you to decide.
- **Gallery background**: right-click an empty part of the gallery → Background, and pick the theme default, white, three grays or black. It applies to the mosaic and the single view.
- **Settings → Mosaic**: rounded corners (None, Small, Medium, Large) and space between items (None, Thin, Normal, Wide).
- **Folder cover zoom**: scroll on the cover to zoom in, then drag it to frame it. Double-click resets it.
- Click the arrow next to the sort name to reverse the order. The sort menu says what each order means ("Newest first", "A to Z"…).

### Fixed
- Dragging the folder cover did nothing when the image already fit the frame.
- The Location list in the folder panel is now drawn by the app, so it follows the dark theme.
- The ascending and descending sort icons were swapped.
- Deleting in the single view left an empty screen. It now shows the next item (or the previous one at the end).
- Possible Duplicates no longer chains unrelated images into one big group.
- A view with no items and no filters said "Try removing some filters".

## 0.1.0 — 2026-12-04

### New
- **New icon**: a yellow archive box, the box where your visual references live.
- **Reframe a folder cover**: drag the cover in the folder panel to choose which part shows. Double-click centers it again.
- **Amount** slider in the Exact color filter: find images where the color covers a little, some, half or most of the picture, not just images that contain it.
- **New color picker** for Exact color, in the app's own style: color square, hue bar, hex field and your last used colors.
- A vertical line joins each folder to its subfolders in the sidebar.

### Changed
- The mosaic size slider now moves in 7 steps, marked on the track, and the smallest size is smaller than before.
- The folder cover fills the whole width at the top of the right panel, without the colored border.
- Import now has the down-arrow icon and Export an up-arrow icon.
- The tag count sits next to "Tags" in the sidebar: "Tags (12)".

### Fixed
- Automatic updates: the 0.0.3 installers were never published because the release build failed, so there was nothing to update to. Fixed in the release setup.
- Transparent SVG, AVIF and HEIC images showed a dark box behind them in the mosaic. Their previews are redone once with transparency.
- The Location list in the folder panel opened with light colors in the dark theme.
- "Export folder as ZIP" in the folder panel had uneven space above and below.

## 0.0.3 — 2026-12-03

### New
- **Automatic updates.** Collector checks for a new version when it opens and every hour, and offers "Update and restart". Settings → Updates has a "Check now" button. Your library is never touched by an update.
- **Export** button next to Import: saves the originals of the selected items, unchanged, into a ZIP file. Also in the right-click menu, for a whole folder, and in the right panel.
- **Capture frame** in the single view of a video (button or `C`): saves the current frame at the video's full resolution as a new image, in the same folders and with the same tags and source link.
- **Drag images from the browser** into the window. The original is downloaded from its link (like pasting), and the source link is kept. Dropping on a folder in the sidebar files it there.
- **Folder panel**: click a folder (with nothing selected) to see and edit its name, color, notes and location, plus item and subfolder counts, total size and cover. "Set as Folder Cover" in the right-click menu.
- **Folder colors** (the 7 Effector colors). Subfolders without their own color use a lighter shade of their parent's.
- **"+" next to Tags** in the sidebar: create a tag before using it.
- **Creation date** in the right panel's top line. It comes from the camera (EXIF) when there is one, from the website for downloads, or from the file.
- **Focus mode**: `F` hides every panel so only the gallery or the image is shown. `F` or `Esc` brings them back.
- **Zoom bar** in the single view: Fit, 100%, −, +, and a percentage you can type. `Z` switches between Fit and 100%, `+`/`−` zoom.
- Right click on an empty part of the gallery: Paste, Import, New folder.

### Changed
- `Delete` now depends on where you are: in a folder it takes the item out of that folder, in a tag it removes that tag, elsewhere it moves to Trash. `Ctrl/Cmd+Delete` always moves to Trash.
- "Empty Trash" moved: right-click Trash in the sidebar, or use the button at the top of the Trash.
- Import is a single button that opens its menu (files, a folder, paste).
- Flat look, like Effector: solid yellow (#FFBB00) instead of gradients, plain black notifications, a flat app icon. Background grays unchanged.
- New icons (Phosphor, the same set as Effector).
- Leaving the single view returns the mosaic to exactly where it was. The "Mosaic" button in the single view was removed (use the toolbar, `G` or `Esc`).
- Tauri updated to 2.12.

## 0.0.2 — 2026-12-03

- Light theme, plus a "Match system" option (Settings → Appearance). Dark stays the default.
- Fixed the installer build: JavaScript and Rust Tauri packages are now on matching versions.

## 0.0.1 — 2026-12-03

First version.

### Library and sync
- The library is a folder (`Name.library`) that can live inside Google Drive.
- Originals are stored byte for byte, never resized or recompressed.
- Every change goes into a log written only by the computer that made it, so two computers never edit the same file. Both can be open at the same time.
- The local search index lives outside the library and is rebuilt from the logs if it is lost.
- Daily snapshots of all metadata (last 30 days kept per computer).

### Adding things
- Paste with Ctrl/Cmd+V: copied files, images copied in a browser (downloads the original from its link when possible, upgrading Pinterest and X/Twitter links to full size), or an image link.
- Import files or whole folders, or drop files on the window (onto a folder in the sidebar to file them there).
- Identical files are detected and skipped.
- Formats: JPG, PNG, GIF, WebP, BMP, TIFF, AVIF, HEIC, SVG, ICO, MP4, MOV, M4V, WebM, MKV, AVI.

### Browsing
- Mosaic view with adjustable size, and single-item view with zoom (scroll wheel, double click) and pan.
- Videos and GIFs play on hover, or always loop muted (Settings).
- Left panel: All items, Recently added, Uncategorized, Untagged, Possible duplicates, Trash, folders and subfolders, tags.
- Right panel: name, stars, pick/reject, color label, color palette, tags, folders, notes, source link, dimensions, EXIF.
- Filter bar: text, rating, flag, label, type, shape (portrait, landscape, square, panorama), dominant color, tone (B&W, colorful, warm, cool, light, dark), exact color with tolerance, tags, minimum size, source website.
- Sort by date added, date created, rating, name, size, or shuffle.

### Getting things out
- Right click → Copy Image (full resolution) to paste into Canva, Docs, Figma…
- Copy File, and drag items out of the app to any app or folder.
- Show in Explorer/Finder, open source link.

### Shortcuts
- `0`–`5` stars, `P` pick, `X` reject, `U` unflag, `6`–`9` color labels
- `Enter`/`Space` open or close an item, `G` mosaic, `E` single view, arrows to move
- `Ctrl/Cmd+V` paste, `Ctrl/Cmd+C` copy, `Ctrl/Cmd+A` select all, `Ctrl/Cmd+I` import, `Ctrl/Cmd+F` search
- `Delete` move to Trash, `Tab` hide/show side panels

(0.0.3 adds `F` focus mode, `Z` fit/100%, `C` capture frame, `Ctrl/Cmd+Delete` Trash from anywhere.)
