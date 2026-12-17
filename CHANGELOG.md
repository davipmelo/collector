# Changelog

Versions follow `MAJOR.MINOR.PATCH`.

## 0.7.1 — 2026-12-17

Find pictures by describing them, a tag panel beside the picture that shows every tag with how well it fits, whole pictures in the grid, and a Windows app that needs nothing else installed.

### New
- **Search by meaning.** Click the sparkle in the search box and describe what is in the picture ("foggy forest", "woman in red"): the local AI finds it, **even without any tag**, closest first. It works with the other filters and in any folder or tag.
  - It understands Portuguese and English. If a short word brings odd results, say a little more ("sea with waves" rather than "sea"); English is still a bit more precise.
  - It needs the local AI (the same download as Tagging). The first search after opening the app takes a few seconds.
- **Whole pictures in the grid.** A button beside the size slider switches between filling the squares (cropped, as before) and showing each picture whole, with plain bars beside it. The choice is kept.
- **The installed version** shows beside the name Collector, at the top left.

### Changed
- **Tagging (T) now opens beside the picture, not over it.** It takes the right panel's place and stays open while you go from one picture to the next: the suggestions follow. ← and → change pictures without leaving the field, ↑ and ↓ go through the tags, Esc closes it.
- **It shows all your tags at once**, to recognize instead of remember: the ones the AI finds likely first, then the recent ones, then each tag group. Each tag shows its chance of fitting, and its description when you point at it.
- **Enter adds the first tag found** while you type. Making a new tag is now a separate line at the end of the list, so typing "car" no longer makes a new tag when you have "cars".
- **The zoom bar of pictures** now looks like the ones for PDFs and videos: centered at the bottom, with the same buttons. A picture that fits the window leaves room for it, so nothing is covered.
- Accents don't matter when looking for a tag: "pos" finds "Pós".

### Fixed
- In "Untagged", the arrows go on to the next picture after you tag one, instead of going back to the first.
- **Windows: "MSVCP140_1.dll was not found".** The app no longer needs the Visual C++ Redistributable: the files it uses come in the installer.
- **Windows: the AI gets the version of DirectML it needs**, in the installer, instead of depending on the one in Windows, which is often older and could leave the AI on the processor, much slower.
- The AI's engine no longer has Microsoft's usage reporting on (Windows).

### Removed
- The tag window that opened in the middle of the screen: the panel beside the picture took its place.

---

<!-- pt-BR -->
**Em português**

Encontre imagens descrevendo-as, um painel de etiquetas ao lado da imagem que mostra todas elas e o quanto combinam, imagens inteiras na grade e um app de Windows que não precisa de mais nada instalado.

### Adicionado
- **Busca por significado.** Clique no brilho da caixa de busca e descreva o que há na imagem ("floresta com neblina", "mulher de vermelho"): a IA local encontra, **mesmo sem etiqueta**, das mais próximas para as menos. Funciona junto com os outros filtros e em qualquer pasta ou etiqueta.
  - Entende português e inglês. Se uma palavra curta trouxer resultados estranhos, diga um pouco mais ("mar com ondas" em vez de "mar"); em inglês ainda é um pouco mais precisa.
  - Precisa da IA local (o mesmo download do Etiquetar). A primeira busca depois de abrir o app leva alguns segundos.
- **Imagens inteiras na grade.** Um botão ao lado do controle de tamanho alterna entre preencher os quadrados (com corte, como antes) e mostrar cada imagem inteira, com faixas lisas ao lado. A escolha fica guardada.
- **A versão instalada** aparece ao lado do nome Collector, no canto superior esquerdo.

### Alterado
- **Etiquetar (T) agora abre ao lado da imagem, não por cima.** O painel ocupa o lugar do painel direito e continua aberto enquanto você passa de uma imagem para outra: as sugestões acompanham. ← e → trocam de imagem sem sair do campo, ↑ e ↓ andam pelas etiquetas e Esc fecha.
- **Ele mostra todas as suas etiquetas de uma vez**, para reconhecer em vez de lembrar: primeiro as que a IA acha prováveis, depois as recentes, depois cada grupo de etiquetas. Cada uma mostra a chance de combinar e, ao passar o mouse, a descrição.
- **Enter adiciona a primeira etiqueta encontrada** enquanto você digita. Criar uma etiqueta nova agora é uma linha separada no fim da lista, então digitar "car" não cria mais uma etiqueta nova quando você já tem "carros".
- **A barra de zoom das imagens** agora segue o visual das de PDF e vídeo: centralizada embaixo, com os mesmos botões. A imagem ajustada à janela deixa espaço para ela, então nada fica coberto.
- Acentos não fazem diferença ao procurar uma etiqueta: "pos" encontra "Pós".

### Corrigido
- Em "Sem etiquetas", as setas seguem para a próxima imagem depois que você etiqueta uma, em vez de voltar para a primeira.
- **Windows: "MSVCP140_1.dll não foi encontrado".** O app não precisa mais do Visual C++ Redistributable: os arquivos que ele usa vêm no instalador.
- **Windows: a IA recebe a versão do DirectML de que precisa**, no instalador, em vez de depender da que vem no Windows, que costuma ser mais antiga e podia deixar a IA no processador, bem mais lenta.
- O motor da IA não fica mais com o envio de dados de uso da Microsoft ligado (Windows).

### Removido
- A janela de etiquetas que abria no meio da tela: o painel ao lado da imagem ficou no lugar dela.

## 0.7.0 — 2026-12-11

The local AI now suggests tags for the pictures you select, and the whole app moves: pictures fly open from the gallery, the gallery slides into place, buttons, tags and windows answer with small springy movements.

### New
- **Suggested tags in the right panel.** Select a picture and, under its tags, the local AI shows up to five dim tags with a **+**: the ones most likely to fit it. A click puts the tag on; the **×** says it doesn't fit (it is never suggested for that picture again, and the AI learns from it, as with Doesn't fit in Tagging). Nothing is tagged without your click.
  - **With many pictures selected**, a tag's chance is the average over them, and the tag shows how many of them it fits (for example **6/8**). A click adds it to all of them, the way you tag a batch of night pictures with "Night" at once.
  - Pointing at a suggestion shows its chance. A new picture gets its suggestions as soon as it is analyzed, a fraction of a second after it comes in.
  - Only tags with at least 5 pictures are suggested. A tag too broad to guess (like a batch's, such as "Vibes") can be left out: right-click it and turn off **Suggest with the AI**.
  - Each tag's classifier is kept and brought up to date in the background, when its pictures, its description or the pictures turned down for it change, so the suggestions are instant. This training uses at most half of the processor, so scrolling and thumbnails never wait for it.
- **Animations**, in Settings → General: **Fast** (the default: short and light, for any computer), **Fancy** (smoother and springier, with extra touches) or **Off**. If your system asks to reduce motion, the app starts with Off.
  - **Opening a picture** makes it grow from its tile into the single view, and going back puts it back in its place in the gallery. The copy stays until the sharp picture is loaded, so the blurred placeholder doesn't flash.
  - **The gallery slides into place**: when a filter changes or pictures leave it (tagged away in Tagging, say), the others move to their new places instead of jumping, and new ones fade in. Opening another folder or tag fades the gallery in.
  - Buttons give way a little when pressed; a tag just added pops in; menus, windows and the selection bar grow in from where they come from; messages slide in and away; a picture's check mark pops when it is marked.
  - With Fancy, also: tiles cascade in, windows come in with a slight blur, and the right panel eases in when you pick another item.
  - Everything that moves only changes position, scale or transparency, which the graphics card does by itself, so it stays smooth on modest computers. The tag Cloud follows the setting too.

### Better
- **The right panel keeps still.** The room for its scrollbar is always kept, so the panel no longer shifts sideways when the scrollbar comes and goes, and the suggestions stay in place (dimmed) while the next picture's are on their way.

---

<!-- pt-BR -->
**Em português**

A IA local agora sugere etiquetas para as imagens que você seleciona, e o app inteiro ganhou movimento: as imagens abrem voando da galeria, a galeria desliza para o lugar, e botões, etiquetas e janelas respondem com pequenos movimentos de mola.

### Novidades
- **Etiquetas sugeridas no painel direito.** Selecione uma imagem e, abaixo das etiquetas dela, a IA local mostra até cinco etiquetas apagadas com um **+**: as mais prováveis de combinar. Um clique coloca a etiqueta; o **×** diz que não combina (ela nunca mais é sugerida para aquela imagem, e a IA aprende com isso, como no Não combina do Etiquetar). Nada é etiquetado sem o seu clique.
  - **Com várias imagens selecionadas**, a chance de cada etiqueta é a média entre elas, e a etiqueta mostra com quantas combina (por exemplo **6/8**). Um clique adiciona a todas, do jeito que você etiqueta um lote de imagens noturnas com "Noite" de uma vez.
  - Passar o mouse sobre uma sugestão mostra a chance dela. Uma imagem nova ganha sugestões assim que é analisada, uma fração de segundo depois de entrar.
  - Só são sugeridas etiquetas com pelo menos 5 imagens. Uma etiqueta ampla demais para adivinhar (como a de um lote, por exemplo "Vibes") pode ficar de fora: clique com o botão direito nela e desligue **Sugerir com a IA**.
  - O classificador de cada etiqueta fica guardado e é atualizado em segundo plano quando as imagens dela, a descrição ou as imagens recusadas mudam, por isso as sugestões aparecem na hora. Esse treino usa no máximo metade do processador, para a rolagem e as miniaturas nunca esperarem por ele.
- **Animações**, em Configurações → Geral: **Rápidas** (o padrão: curtas e leves, para qualquer computador), **Caprichadas** (mais suaves e com mais mola, com toques extras) ou **Desligadas**. Se o sistema pedir para reduzir o movimento, o app começa com Desligadas.
  - **Abrir uma imagem** faz ela crescer a partir da miniatura até a visualização única, e voltar a leva de volta ao lugar dela na galeria. A cópia fica até a imagem nítida carregar, para a versão borrada não piscar.
  - **A galeria desliza para o lugar**: quando um filtro muda ou imagens saem dela (etiquetadas no Etiquetar, por exemplo), as outras vão para o novo lugar em vez de pular, e as novas aparecem suavemente. Abrir outra pasta ou etiqueta faz a galeria surgir com um fade.
  - Os botões cedem um pouco ao clicar; uma etiqueta recém-adicionada aparece com um "pop"; menus, janelas e a barra de seleção crescem a partir de onde vêm; os avisos entram e saem deslizando; o check de uma imagem dá um "pop" ao ser marcado.
  - No modo Caprichadas, também: as miniaturas entram em cascata, as janelas chegam com um leve desfoque e o painel direito surge suavemente ao trocar de item.
  - Tudo o que se move só muda de posição, tamanho ou transparência, o que a placa de vídeo faz sozinha, então continua fluido em computadores mais simples. A Nuvem de etiquetas também segue essa opção.

### Melhorias
- **O painel direito fica parado.** O espaço da barra de rolagem fica sempre reservado, então o painel não pula mais para o lado quando a barra aparece e some, e as sugestões ficam no lugar (esmaecidas) enquanto as da próxima imagem chegam.

## 0.6.1 — 2026-12-11

The local AI finds duplicates the old search missed, Tagging shows only the likely pictures, and folders can be dragged.

### New
- **Drag folders in the left panel.** Drop a folder on another to put it inside, with everything in it; drop it on the **Folders** heading to make it a top folder again. Holding it over a closed folder for a moment opens it, so a subfolder deep down can be reached. A folder can't go into itself or into one of its own subfolders, and Undo takes the move back.

### Better
- **Possible Duplicates uses the local AI**, when it is installed. The search by prints only caught copies framed almost alike; a copy that was zoomed in, cropped at the top and bottom, moved or regraded hard slipped through. Now the AI picks each picture's closest look-alikes, and each pair is then checked picture against picture (one slid over the other at several sizes, comparing tones and edges), so other shots of the same scene, such as a series, are not mistaken for copies.
  - On a real catalog of 2,661 pictures it found about a dozen copies the old search missed (a black-and-white copy of a color picture, film stills cropped differently, a painting with and without its caption), and the search still takes about a second.
  - **Normal** adds only the pairs the AI is sure of; **Loose** adds a few more, where some may just look alike. **Strict** doesn't use it. Pairs you marked as not duplicates stay apart.
- **Tagging shows only the likely pictures.** Instead of every picture without the tag, the list stops where the AI gives a picture less than a 10% chance of fitting, but always shows at least 100. The bar says how many are likely out of how many there are, and **Show all** brings back the rest (**Only the likely ones** hides them again).
- **Tagging goes back to the top after Add or Doesn't fit**, once the list is ranked again with what you just did, so you start over from the new best pictures.

### Fixed
- **Selecting in Tagging (or anywhere in the gallery) no longer makes the page jump.** Clicking a picture scrolled the gallery to show it whole, and unmarking one scrolled to another marked picture, maybe far away. Now a click never scrolls; moving with the arrow keys still does.

---

<!-- pt-BR -->
**Em português**

A IA local acha duplicatas que a busca antiga perdia, Etiquetar mostra só as imagens prováveis, e as pastas podem ser arrastadas.

### Novidades
- **Arraste pastas no painel esquerdo.** Solte uma pasta em outra para colocá-la dentro, com tudo o que tem; solte no título **Pastas** para ela voltar a ser uma pasta principal. Segurar sobre uma pasta fechada por um instante a abre, para chegar numa subpasta lá dentro. Uma pasta não pode ir para dentro dela mesma nem de uma subpasta sua, e o Desfazer desfaz a mudança.

### Melhorias
- **Possíveis duplicados usa a IA local**, quando ela está instalada. A busca por "impressões" só pegava cópias enquadradas quase igual; uma cópia ampliada, cortada em cima e embaixo, deslocada ou com cor muito alterada escapava. Agora a IA escolhe as imagens mais parecidas com cada uma, e cada par é conferido imagem contra imagem (uma deslizada sobre a outra em vários tamanhos, comparando tons e contornos), para que outras fotos da mesma cena, como uma série, não sejam confundidas com cópias.
  - Num catálogo de verdade com 2.661 imagens, ela achou cerca de uma dúzia de cópias que a busca antiga perdia (uma cópia em preto e branco de uma imagem colorida, frames de filme cortados de jeitos diferentes, uma pintura com e sem a legenda), e a busca continua levando cerca de um segundo.
  - **Normal** junta só os pares de que a IA tem certeza; **Ampla** junta mais alguns, e alguns podem ser apenas parecidos. **Rigorosa** não usa a IA. Os pares que você marcou como não duplicatas continuam separados.
- **Etiquetar mostra só as imagens prováveis.** Em vez de todas as imagens sem a etiqueta, a lista para onde a IA dá menos de 10% de chance de combinar, mas mostra sempre pelo menos 100. A barra diz quantas são prováveis de quantas existem, e **Mostrar todas** traz o resto de volta (**Só as prováveis** esconde de novo).
- **Etiquetar volta ao topo depois de Adicionar ou Não combina**, assim que a lista é reordenada com o que você acabou de fazer, para você recomeçar pelas novas melhores imagens.

### Correções
- **Selecionar em Etiquetar (ou em qualquer lugar da galeria) não faz mais a tela pular.** Clicar numa imagem rolava a galeria para mostrá-la inteira, e desmarcar uma rolava até outra imagem marcada, às vezes longe. Agora o clique nunca rola a tela; andar com as setas do teclado continua rolando.

## 0.6.0 — 2026-12-10

Tagging: a local AI, running on your graphics card, shows the pictures that fit a tag, so you tag many at once.

### New
- **Tagging**, in the left panel. Pick one of your tags and the gallery shows every picture that doesn't have it yet, from the most likely to fit to the least.
  - Select with **X** as anywhere else (Select all, then unmark the wrong ones), then **Add “tag”**: they all get it and leave the list.
  - **Doesn't fit** takes the marked pictures out of the list for good: they are never suggested for that tag again. This is kept in the catalog, so it holds on every computer, and Undo takes it back.
  - The list learns as you go: after each Add or Doesn't fit, a small classifier is trained for that tag on the spot, from the pictures that have it and the ones that don't fit.
  - Each picture shows the **chance that it fits the tag**, from 0 to 100%, in a small label in the theme's color.
  - The list of tags shows each tag's description, and you can write or change it right there.
  - The filter bar still works there, to look only among some pictures (a folder, a tag such as Vibes, the untagged ones…).
- **Tag descriptions.** Manage Tags has a **Description** column, and a tag opened in the left panel shows it in the right panel (it was "Notes"). Write what the tag means to you: the AI reads it to find the first pictures. A tag with a description is judged by it; a tag without one, by its name. Descriptions in English work best: the AI understands other languages, but less well.
- **The local AI** (SigLIP 2 So400m) runs on this computer: nothing is sent anywhere and it costs nothing. It is a one-time download of about 1.6 GB, offered in Tagging the first time. Then it analyzes your pictures in the background, and new ones as they come in.
  - **It uses the graphics card**: DirectML on Windows (any recent NVIDIA, AMD or Intel card, nothing else to install) and CoreML on Macs with Apple Silicon. On an RTX 3060 a picture takes about 20 ms, so a few thousand are done in about a minute; on the processor it is about 30 times slower. If the graphics card can't run it, the AI falls back to the processor by itself. Tagging shows which one is in use while it analyzes.
  - On a real catalog (29 tags, four rounds of 50 suggestions) it found 79% of each tag's pictures, against 56% for a first version with a smaller model and no classifier.
  - It needs Windows or a Mac with Apple Silicon (M1 or newer): on Intel Macs, Tagging says it isn't available and the rest of the app works as before.

---

<!-- pt-BR -->
**Em português**

Etiquetar: uma IA local, rodando na sua placa de vídeo, mostra as imagens que combinam com uma etiqueta, para você etiquetar muitas de uma vez.

### Novidades
- **Etiquetar**, no painel esquerdo. Escolha uma das suas etiquetas e a galeria mostra todas as imagens que ainda não a têm, da mais provável de combinar para a menos.
  - Selecione com **X**, como em qualquer lugar (Selecionar tudo e depois desmarcar as erradas), e clique em **Adicionar “etiqueta”**: todas ganham a etiqueta e saem da lista.
  - **Não combina** tira as imagens marcadas da lista de vez: elas nunca mais são sugeridas para aquela etiqueta. Isso fica guardado no catálogo, então vale em todos os computadores, e o Desfazer volta atrás.
  - A lista aprende enquanto você usa: depois de cada Adicionar ou Não combina, um pequeno classificador é treinado na hora para aquela etiqueta, com as imagens que já a têm e as que não combinam.
  - Cada imagem mostra a **chance de combinar com a etiqueta**, de 0 a 100%, numa etiquetinha na cor do tema.
  - A lista de etiquetas mostra a descrição de cada uma, e dá para escrever ou mudar ali mesmo.
  - A barra de filtros continua valendo ali, para procurar só entre algumas imagens (uma pasta, uma etiqueta como Vibes, as sem etiqueta…).
- **Descrição das etiquetas.** Gerenciar Etiquetas ganhou a coluna **Descrição**, e uma etiqueta aberta no painel esquerdo mostra a descrição no painel direito (era "Notas"). Escreva o que a etiqueta significa para você: a IA lê isso para achar as primeiras imagens. Uma etiqueta com descrição é julgada por ela; sem descrição, pelo nome. Descrições em inglês funcionam melhor: a IA entende outras línguas, mas menos bem.
- **A IA local** (SigLIP 2 So400m) roda neste computador: nada é enviado para lugar nenhum e não custa nada. É um download único de cerca de 1,6 GB, oferecido em Etiquetar na primeira vez. Depois ela analisa suas imagens em segundo plano, e as novas conforme chegam.
  - **Ela usa a placa de vídeo**: DirectML no Windows (qualquer placa NVIDIA, AMD ou Intel recente, sem instalar mais nada) e CoreML nos Macs com Apple Silicon. Numa RTX 3060 cada imagem leva uns 20 ms, então alguns milhares ficam prontos em cerca de um minuto; no processador é umas 30 vezes mais lento. Se a placa de vídeo não der conta, a IA passa sozinha para o processador. Etiquetar mostra qual dos dois está em uso enquanto analisa.
  - Num catálogo de verdade (29 etiquetas, quatro rodadas de 50 sugestões), ela achou 79% das imagens de cada etiqueta, contra 56% de uma primeira versão com um modelo menor e sem o classificador.
  - Ela precisa de Windows ou de um Mac com Apple Silicon (M1 ou mais novo): em Macs com Intel, Etiquetar avisa que ela não está disponível e o resto do app funciona como antes.

## 0.5.2 — 2026-12-08

New items take the tags you are looking at.

### Better
- **Adding items while filtering by tags gives them those tags.** Before, an item added with a Tags filter on went into the catalog but vanished from view at once, because it did not have the tags. Now it gets them, like an item added in an open folder goes into that folder. It works for every way of adding: dragging in, pasting, importing files, links, YouTube videos and new texts.
  - With **all** picked in the Tags filter, the new items get every tag in it. With **any**, they get the tag only when there is just one: with several, there is no telling which one you meant, so they get none.
  - A tag open in the left panel counts too, and so do several tags picked there with **all**.
  - Tags you excluded and the Number of tags are left alone.
  - The note after adding says which tags the items got, and undoing the import takes the tags off with it, in one step.

---

<!-- pt-BR -->
**Em português**

Itens novos ganham as etiquetas que você está vendo.

### Melhorias
- **Adicionar itens com um filtro de etiquetas ativo dá a eles essas etiquetas.** Antes, um item adicionado com o filtro de Etiquetas ligado entrava no catálogo mas sumia da tela na hora, porque não tinha as etiquetas. Agora ele ganha as etiquetas, do mesmo jeito que um item adicionado com uma pasta aberta entra nessa pasta. Vale para todo jeito de adicionar: arrastar, colar, importar arquivos, links, vídeos do YouTube e textos novos.
  - Com **todas** no filtro de Etiquetas, os itens novos ganham todas as etiquetas dele. Com **qualquer**, ganham a etiqueta só quando há uma: com várias, não dá para saber qual você quis, então não ganham nenhuma.
  - Uma etiqueta aberta no painel esquerdo também conta, assim como várias escolhidas ali com **todas**.
  - Etiquetas excluídas e o Número de etiquetas ficam de fora.
  - O aviso depois de adicionar diz quais etiquetas os itens ganharam, e desfazer a importação tira as etiquetas junto, num passo só.

## 0.5.1 — 2026-12-08

A Cloud trail that ends where it should, a number of tags you type yourself, filtering by dragging items, and better tag suggestions.

### New
- **Drag items onto the search box to see their kind.** Select some items, drag them and let go on the search box: the Tags filter becomes every tag *all* of them have (with "all" picked), so you see just the items that share them. The search box lights up while you hold them over it. If they have no tag in common, a note says so and the filter stays as it was.
- **Number of tags, typed in.** In the Tags filter, **Number of tags** now has **Any** and **None** on top, and below them a comparison (**<**, **≤**, **=**, **≥**, **>**) with a box to type any number. For example, ≤ 2 shows the items with two tags or fewer. Typing a number without picking a comparison uses =.

### Better
- **The Cloud's trail.** As you pick tags, only the tags that would narrow the items down further stay lit. A tag that *every* item shown already has goes dark, because picking it would show the same items. With a single item left, only the tags you picked stay lit: the trail ends there, with nothing left to click that changes nothing.
- **Smarter tag suggestions** in the right panel. They weigh several clues together:
  - items tagged like this one, where a rare tag counts more than one half the catalog has (Moda + Camiseta says more than Arte);
  - where the item came from: the other items of its import, its folders and the site of its link. A batch of Doré drawings suggests "Doré" loudly, while a mixed batch suggests little;
  - a tag's name in the file name or the link (simon-stalenhag-04.jpg → Simon Stalenhag);
  - pictures that look alike, as before.
  Tags most of the catalog has are held back a little, and weak guesses are not shown. Items with no tags at all now get suggestions too.

### Fixed
- The Number of tags row no longer spills out of the Tags menu.

---

<!-- pt-BR -->
**Em português**

Uma trilha na nuvem que termina onde deve, número de etiquetas digitado por você, filtrar arrastando itens e sugestões de etiquetas melhores.

### Novidades
- **Arraste itens para a busca para ver os parecidos.** Selecione alguns itens, arraste e solte na caixa de busca: o filtro de Etiquetas passa a ser todas as etiquetas que *todos* eles têm (no modo "todas"), e você vê só os itens que têm essas etiquetas. A caixa de busca acende enquanto você segura os itens sobre ela. Se eles não tiverem nenhuma etiqueta em comum, um aviso diz isso e o filtro fica como estava.
- **Número de etiquetas digitado.** No filtro de Etiquetas, **Número de etiquetas** agora tem **Qualquer** e **Nenhuma** em cima e, embaixo, uma comparação (**<**, **≤**, **=**, **≥**, **>**) com um campo para digitar qualquer número. Por exemplo, ≤ 2 mostra os itens com duas etiquetas ou menos. Digitar um número sem escolher a comparação usa =.

### Melhorias
- **A trilha da nuvem.** Conforme você escolhe etiquetas, só continuam acesas as que ainda diminuem os itens. Uma etiqueta que *todos* os itens mostrados já têm se apaga, porque escolhê-la mostraria os mesmos itens. Quando sobra um item só, só as etiquetas escolhidas ficam acesas: a trilha termina ali, sem bolinha acesa que não muda nada.
- **Sugestões de etiquetas mais espertas** no painel direito. Elas juntam várias pistas:
  - itens tagueados parecido com este, em que uma etiqueta rara pesa mais do que uma que metade do catálogo tem (Moda + Camiseta diz mais que Arte);
  - de onde o item veio: os outros itens da mesma importação, as pastas e o site do link. Um lote de desenhos do Doré sugere "Doré" com força; um lote misturado sugere pouco;
  - o nome de uma etiqueta no nome do arquivo ou no link (simon-stalenhag-04.jpg → Simon Stalenhag);
  - imagens parecidas, como antes.
  Etiquetas que estão na maior parte do catálogo pesam um pouco menos, e palpites fracos não aparecem. Itens sem nenhuma etiqueta agora também recebem sugestões.

### Correções
- A linha de Número de etiquetas não sai mais para fora do menu de Etiquetas.

## 0.5.0 — 2026-12-07

The Cloud: your tags as a map, to see what goes with what and get to the items from there.

### New
- **The Cloud** (**N**, or the new button next to List): every tag of what is open, as a point. The bigger the point, the more items have that tag. Two tags are joined by a line when items have both, and the thicker the line, the more often they go together. Each tag keeps only its strongest lines, so the Cloud shows the groups in your collection instead of a tangle. Each theme draws it in two colors of its own: a striking one for the points and a quiet, low-saturation one for the connections. The theme's accent marks the tags you pick.
- **Click tags to see what they have in common.** A click puts the tag in the Tags filter (the filter bar shows it too), and the items with all the picked tags appear in a bar at the bottom of the window, which scrolls sideways (up to 150, with a "+N" that opens the rest). The bar never covers the tags, so you can keep clicking more of them. The tags the picked ones have in common gather around them in rings, and go back to their places when you let go. The tags that still go with the picked ones stay lit, each with how many of those items have it. Everything else fades. **Open in the gallery** goes back to the mosaic, grid or list with that filter. **Alt+click** leaves a tag out instead.
- In the Cloud, **double-click a tag** to open it in the gallery. Right-click a tag for its usual menu (rename, color, merge…). Click an item in the bar to see it in the right panel, double-click it to open it large, or right-click it for its menu.
- **Show in the Cloud**, in an item's right-click menu: the item's tags lit, and, in the bar at the bottom, the item and up to 24 items that share the most tags with it.
- **Tidy Up** (the broom at the top right of the Cloud): tags that are almost always together (80% or more), with a button to merge them, tags on a single item, and how many items have no tags. Tidy Up only suggests: nothing changes until you click, and merging asks first.
- **Drag** to move around the Cloud, and use the mouse wheel to zoom. The Cloud's tools sit folded in one small button at its top right corner: its arrow slides them open, and closes them again. **Show the whole Cloud** (or double-click an empty spot) fits everything in the window. **Lay the Cloud out again** rearranges it.
- **Every Cloud keeps the same proportions**: a folder's or a tag's Cloud is never shown closer than the whole catalog's, and a tag's point is sized by how many items it has against the whole catalog. What you set in the settings looks the same everywhere.
- The Cloud follows what is open: a folder, a smart bin, an import, and the other filters (search, stars, type, look…). Each place keeps its own arrangement, starting from the whole catalog's, so a tag is in about the same spot everywhere.
- **Cloud settings** (the sliders button at the top right of the Cloud), in sections that fold away: the points in one color or in the tags' own colors; the points' and the connections' colors (a few of the theme's own, or any other, kept per theme); background (the theme's, or a soft light in a color you pick, with its strength); point size (from very small up), how much bigger the big tags are (at 0 every point is the same size), glow (a light fading out around each point: its opacity and how far it reaches) and spacing; how many of the connections show (from each tag's strongest to all of them), their opacity and thickness; names on or off, their size and how many show. **Back to the defaults** is there too. Everything is saved on this computer as you change it.
- **Moves smoothly**: tags glide to their places like springs, picked tags gather the ones they share, things fade in and out, the camera eases, and panels slide in and out. Picking a tag centers it and its rings spread out to fill the window, at a zoom where every point is easy to see, whether it shares a few tags or many; letting go zooms back out to the whole Cloud, filling the window.
- **The "i" button** next to the settings explains the Cloud, with its mouse and keyboard moves laid out as keys.
- **Esc** in the Cloud takes back the item it was opened from, then the picked tags.

### Light
- The Cloud's code loads only when it is first shown, or a few seconds after a catalog opens, while the app is idle.
- **Tags that go together sit together, in neighborhoods.** The Cloud is laid out with ForceAtlas2 (Gephi's layout), and two tags come closer the more they show up together *beyond chance*: a tag on nearly everything (like Vibes) no longer pulls everything toward it. Cars with cars, fashion with fashion, photography with photography. A tag on a single item sits next to that item's other tags. Clouds laid out before this version are laid out again once, on their own.
- Working out the Cloud happens in the background, away from the window: the app keeps responding even on a large catalog. It is worked out once and kept on this computer, so the next time it opens at once. Then only new tags are placed, next to the tags they go with.
- Nothing moves while you just look at it: the Cloud is drawn only when something changes. Items are drawn only when asked for, and only their thumbnails.
- In tests with made-up catalogs: 2,500 items and 300 tags take about 0.15 s; 20,000 items and 1,500 tags take under a second, once.

### Compatibility
- The Cloud is only on computers with 0.5.0, and nothing in the catalog changes for it. Where each tag sits is kept on each computer.

---

<!-- pt-BR -->
**Em português**

A nuvem: suas etiquetas como um mapa, para ver o que combina com o quê e chegar aos itens a partir dali.

### Novidades
- **A nuvem** (**N**, ou o novo botão ao lado de Lista): cada etiqueta do que está aberto vira um ponto. Quanto maior o ponto, mais itens têm aquela etiqueta. Duas etiquetas ficam ligadas por uma linha quando há itens com as duas, e quanto mais grossa a linha, mais vezes elas aparecem juntas. Cada etiqueta guarda só as ligações mais fortes, então a nuvem mostra os grupos da sua coleção em vez de um emaranhado. Cada tema desenha a nuvem com duas cores próprias: uma marcante para os pontos e uma sutil, pouco saturada, para as conexões. A cor de destaque do tema marca as etiquetas escolhidas.
- **Clique nas etiquetas para ver o que elas têm em comum.** O clique põe a etiqueta no filtro de Etiquetas (a barra de filtros mostra também), e os itens com todas as etiquetas escolhidas aparecem numa barra embaixo da janela, que rola para o lado (até 150, com um "+N" que abre o resto). A barra nunca cobre as etiquetas, então dá para continuar clicando em outras. As etiquetas em comum com as escolhidas se juntam em anéis em volta delas e voltam para o lugar quando você solta. As etiquetas que ainda combinam com as escolhidas continuam acesas, cada uma com quantos desses itens têm ela. O resto fica apagado. **Abrir na galeria** volta ao mosaico, à grade ou à lista com esse filtro. **Alt+clique** deixa uma etiqueta de fora.
- Na nuvem, **clique duas vezes numa etiqueta** para abri-la na galeria. Clique com o botão direito numa etiqueta para o menu de sempre (renomear, cor, juntar…). Clique num item da barra para vê-lo no painel direito, clique duas vezes para abri-lo grande, ou use o botão direito para o menu dele.
- **Mostrar na nuvem**, no menu do botão direito de um item: as etiquetas dele acesas e, na barra de baixo, o item e até 24 itens que têm mais etiquetas em comum com ele.
- **Arrumar** (a vassoura no canto de cima da nuvem): etiquetas que quase sempre aparecem juntas (80% ou mais), com um botão para juntar, etiquetas com um item só e quantos itens não têm etiqueta. O Arrumar só sugere: nada muda até você clicar, e juntar pede confirmação.
- **Arraste** para andar pela nuvem, e use a rodinha do mouse para aproximar. As ferramentas da nuvem ficam recolhidas num botãozinho no canto de cima, à direita: a setinha abre elas deslizando, e fecha de novo. **Mostrar a nuvem inteira** (ou clique duas vezes num espaço vazio) cabe tudo na janela. **Reorganizar a nuvem** arruma ela de novo.
- **Toda nuvem mantém as mesmas proporções**: a nuvem de uma pasta ou de uma etiqueta nunca aparece mais perto que a do catálogo inteiro, e o ponto de cada etiqueta tem o tamanho de quantos itens ela tem comparado ao catálogo todo. O que você ajusta nas configurações fica igual em todo lugar.
- A nuvem segue o que está aberto: uma pasta, uma pasta inteligente, uma importação, e os outros filtros (busca, estrelas, tipo, aparência…). Cada lugar guarda a sua arrumação, começando pela do catálogo inteiro, então uma etiqueta fica mais ou menos no mesmo lugar em todos.
- **Configurações da nuvem** (o botão de controles no canto de cima da nuvem), em seções que abrem e fecham: pontos numa cor só ou nas cores das etiquetas; a cor dos pontos e a das conexões (algumas do próprio tema, ou qualquer outra, lembradas por tema); fundo (o do tema, ou uma luz suave na cor que você escolher, com intensidade); tamanho dos pontos (de bem pequenos para cima), o quanto as etiquetas grandes crescem (no 0 todos os pontos têm o mesmo tamanho), brilho (uma luz que se desfaz em volta de cada ponto: a opacidade e até onde vai) e espaçamento; quantas conexões aparecem (das mais fortes de cada etiqueta até todas), a opacidade e a espessura; nomes ligados ou não, o tamanho e quantos aparecem. **Voltar ao padrão** também está lá. Tudo fica salvo neste computador assim que você muda.
- **Movimento fluido**: as etiquetas deslizam para o lugar como molas, as escolhidas juntam as que têm em comum, tudo aparece e some suavemente, a câmera desliza e os painéis entram e saem deslizando. Escolher uma etiqueta centraliza ela e os anéis se abrem até ocupar a janela, num zoom em que todos os pontos aparecem bem, tenha ela poucas ou muitas etiquetas em comum; soltar afasta de volta para a nuvem inteira, ocupando a janela.
- **O botão "i"** ao lado das configurações explica a nuvem, com os atalhos de mouse e teclado mostrados como teclas.
- **Esc** na nuvem desfaz primeiro o item de onde ela foi aberta e depois as etiquetas escolhidas.

### Leve
- O código da nuvem só é carregado quando ela aparece pela primeira vez, ou alguns segundos depois que um catálogo abre, enquanto o app está parado.
- **Etiquetas que combinam ficam juntas, em bairros.** A nuvem é arrumada pelo ForceAtlas2 (o algoritmo do Gephi), e duas etiquetas se aproximam quanto mais aparecem juntas *além do acaso*: uma etiqueta que está em quase tudo (como Vibes) não puxa mais tudo para perto dela. Carros com carros, moda com moda, fotografia com fotografia. Uma etiqueta de um item só fica ao lado das etiquetas desse item. As nuvens arrumadas antes desta versão são arrumadas de novo uma vez, sozinhas.
- A nuvem é montada em segundo plano, fora da janela: o app continua respondendo mesmo num catálogo grande. Ela é montada uma vez e guardada neste computador, então da próxima vez abre na hora. Depois disso, só as etiquetas novas são posicionadas, perto das etiquetas com que combinam.
- Nada se mexe enquanto você só olha: a nuvem só é redesenhada quando algo muda. Os itens só são desenhados quando pedidos, e só as miniaturas.
- Em testes com catálogos inventados: 2.500 itens e 300 etiquetas levam cerca de 0,15 s; 20.000 itens e 1.500 etiquetas levam menos de um segundo, uma vez.

### Compatibilidade
- A nuvem só existe nos computadores com a 0.5.0, e nada no catálogo muda por causa dela. A posição de cada etiqueta fica guardada em cada computador.

## 0.4.1 — 2026-12-07

Pin items to the top, see each import, copy tags between items, and a tidier list.

### New
- **Pin to the Top**: right-click items and choose **Pin to the Top** to keep them first, whatever the sort. Each folder, smart bin and tag has its own pins, and so does All Items (and Recently Added, Favorites, Uncategorized and Untagged). Pinned items show a pin. **Unpin** takes them back. Ctrl/⌘+Z undoes it.
- **Import Batches**, in the left panel under Recently Added: every import of 10 items or more (a drop, a folder…), newest first, with the date and time and how many items it brought. Click one to see what came in with it. Imports from before 0.4.1 are grouped by time: items added within 3 minutes of each other count as one import.
- **Copy Tags and Paste Tags**, in an item's right-click menu (Ctrl/⌘+Shift+C and Ctrl/⌘+Shift+V): copy the tags of an item (of all the selected items, when there are several) and put them on others. **Paste Tags (Replace)** leaves the items with only those tags.
- **Change several tags at once from the left panel**: Ctrl/⌘+click or Shift+click tags, and the right panel colors, groups, favorites, merges or deletes them all.
- **Rename…** in Manage Tags (double-clicking a tag still works too). Its box opens in front of the window.
- **Tab in the Tags filter**: type part of a tag's name and press Tab. The first tag found goes into the filter and the box clears for the next one. That tag is highlighted while you type.

### Changed
- **The list view has one row height**: short rows. The tall rows, the J shortcut for them and the size slider in the list are gone.
- **Name in the list resizes like the other columns**: drag the line at its right edge, just before Type. Double-click that line and Name fills the room left again. The columns stop at the end of the gallery: a drag goes no further, and the list never scrolls sideways.
- **The list's headings, stuck to the top while you scroll**, become a solid band the width of the gallery, in the same color as when they aren't stuck, instead of a box with a border.
- **Choose the Columns shows a ✓ next to the columns already shown.** The Tags sort menu shows its ✓ marks too.
- **The video bar in the single view follows the theme**, like the PDF bar.
- **The bars at the bottom of the single view** (video, PDF, zoom) are solid instead of see-through, with a soft shadow, so they stand out over the picture.
- **Moving a zoomed picture**: when it's zoomed past "fit", just click and drag. Holding Space isn't needed any more (it still works).
- **The PDF badge in the grid and mosaic** says "PDF". The number of pages has a badge of its own, which is left out when the picture is too narrow for it, so nothing gets cut through the middle.
- **Favorite tags have a filled tag icon** in the left panel. The color stays the tag's color, and the star after the name is gone.
- **The Tags heading in the left panel** has three buttons: sort, **+** (a new tag or a new tag group, like the + next to Folders) and a gear for **Manage Tags**. New Tag, New Tag Group and Manage Tags left the sort menu.
- **The right panel's preview is larger, with a fixed height**: the panel no longer jumps around from one picture to the next, and each picture fits inside it. It folds away with the button on its corner (**Preview** brings it back). Collector remembers the choice.
- **Tags in the Tags filter go to the top**, A to Z, under **In the filter**, as you pick them.
- **All comes first and is the default** in the Tags filter and when several folders or tags are open at once. **Any** is the other choice.

### Fixed
- **Collector kept a second icon in the Dock after each update** (macOS) instead of opening from the one pinned there. The app is now signed as a whole, so macOS recognizes it as the same app from version to version. This takes effect from the update after 0.4.1. If a second icon shows up when 0.4.1 installs, run `killall Dock` in Terminal (or pin it again) one last time.
- Check marks (✓) in menus opened from a button (Choose the Columns, the Tags sort menu) didn't show.
- The pages of a PDF could stay blank in the single view (thumbnails too) until Collector was opened again.
- In the smallest grid and mosaic sizes, the PDF badge was cut off.

### Compatibility
- Pins and import batches show only on computers with 0.4.1. Older versions ignore them, and nothing else changes for them.
- The catalog's index is rebuilt once when 0.4.1 first opens it (it may take a moment on a large catalog).

---

<!-- pt-BR -->
**Em português**

Fixe itens no topo, veja cada importação, copie etiquetas de um item para outro, e uma lista mais arrumada.

### Novidades
- **Fixar no topo**: clique com o botão direito em itens e escolha **Fixar no topo** para que fiquem sempre primeiro, seja qual for a ordem. Cada pasta, pasta inteligente e etiqueta tem os seus fixados, e Todos os itens também (e Adicionados recentemente, Favoritos, Sem pasta e Sem etiquetas). Itens fixados mostram um alfinete. **Desafixar** volta ao normal. Ctrl/⌘+Z desfaz.
- **Lotes importados**, no painel esquerdo abaixo de Adicionados recentemente: cada importação de 10 itens ou mais (arrastar, uma pasta…), da mais nova para a mais antiga, com data, hora e quantos itens trouxe. Clique numa para ver o que veio com ela. Importações de antes da 0.4.1 são agrupadas pelo horário: itens adicionados com até 3 minutos de diferença contam como uma importação.
- **Copiar etiquetas e Colar etiquetas**, no menu do botão direito de um item (Ctrl/⌘+Shift+C e Ctrl/⌘+Shift+V): copie as etiquetas de um item (de todos os selecionados, quando são vários) e ponha em outros. **Colar etiquetas (substituir)** deixa os itens só com essas etiquetas.
- **Mude várias etiquetas de uma vez pelo painel esquerdo**: Ctrl/⌘+clique ou Shift+clique nas etiquetas, e o painel direito colore, agrupa, favorita, junta ou exclui todas.
- **Renomear…** em Gerenciar etiquetas (clicar duas vezes numa etiqueta continua funcionando). A caixa abre na frente da janela.
- **Tab no filtro de Etiquetas**: digite parte do nome e aperte Tab. A primeira etiqueta encontrada entra no filtro e a caixa fica limpa para a próxima. Essa etiqueta fica destacada enquanto você digita.

### Mudanças
- **A lista tem uma só altura de linha**: a baixa. As linhas altas, o atalho J para elas e o controle de tamanho na lista saíram.
- **O Nome na lista muda de largura como as outras colunas**: arraste a linha na borda direita dele, logo antes de Tipo. Clique duas vezes nessa linha e o Nome volta a ocupar o espaço que sobra. As colunas param no fim da galeria: o arraste não passa dali, e a lista nunca rola para o lado.
- **Os títulos da lista, presos no topo enquanto você rola**, viram uma faixa sólida da largura da galeria, na mesma cor de quando estão soltos, em vez de uma caixa com borda.
- **Escolher as colunas mostra um ✓ nas colunas que já aparecem.** O menu de ordem das Etiquetas também mostra os seus ✓.
- **A barra do vídeo no item único segue o tema**, como a barra do PDF.
- **As barras no pé do item único** (vídeo, PDF, zoom) são sólidas em vez de transparentes, com uma sombra suave, para se destacarem sobre a imagem.
- **Mover uma imagem ampliada**: com o zoom acima do "ajustar", é só clicar e arrastar. Não precisa mais segurar Espaço (mas ainda funciona).
- **O selo do PDF na grade e no mosaico** diz "PDF". O número de páginas tem um selo próprio, que some quando a imagem é estreita demais, para nada ficar cortado no meio.
- **Etiquetas favoritas têm o ícone de etiqueta preenchido** no painel esquerdo. A cor continua sendo a da etiqueta, e a estrela depois do nome saiu.
- **O título Etiquetas no painel esquerdo** tem três botões: ordem, **+** (uma etiqueta nova ou um grupo novo, como o + ao lado de Pastas) e uma engrenagem para **Gerenciar etiquetas**. Nova etiqueta, Novo grupo e Gerenciar etiquetas saíram do menu de ordem.
- **A prévia do painel direito é maior, com altura fixa**: o painel não muda de layout de uma imagem para outra, e cada imagem se encaixa dentro dela. Pode ser recolhida com o botão no canto dela (**Prévia** traz de volta). O Collector lembra a escolha.
- **As etiquetas escolhidas no filtro de Etiquetas sobem para o topo**, de A a Z, em **No filtro**.
- **Todas vem primeiro e é o padrão** no filtro de Etiquetas e quando várias pastas ou etiquetas estão abertas ao mesmo tempo. **Qualquer** é a outra opção.

### Correções
- **O Collector deixava um segundo ícone na Dock a cada atualização** (macOS) em vez de abrir pelo ícone fixado. Agora o app é assinado por inteiro, então o macOS o reconhece como o mesmo app de uma versão para outra. Isso vale a partir da atualização seguinte à 0.4.1. Se aparecer um segundo ícone quando a 0.4.1 instalar, rode `killall Dock` no Terminal (ou fixe de novo) uma última vez.
- As marcas ✓ nos menus abertos por um botão (Escolher as colunas, o menu de ordem das Etiquetas) não apareciam.
- As páginas de um PDF podiam ficar em branco no item único (e as miniaturas também) até o Collector ser aberto de novo.
- Nos menores tamanhos da grade e do mosaico, o selo do PDF ficava cortado.

### Compatibilidade
- Fixados e lotes importados só aparecem nos computadores com a 0.4.1. Versões anteriores os ignoram, e nada mais muda para elas.
- O índice do catálogo é refeito uma vez quando a 0.4.1 o abre pela primeira vez (pode levar um momento num catálogo grande).

## 0.4.0 — 2026-12-07

Tags you can organize, a list view, PDFs and web links, and shortcuts for everything.

### New
- **Tags of their own.** A tag now has a color, a favorite mark, a note, a cover and a group, and renaming it changes it everywhere at once.
  - **Colors** show on the tag in the left panel, on the tag chips and in the list.
  - **Favorite tags** have a star right after their name, and can come first in every tag list (**Favorites on Top**, in the sort menu next to Tags).
  - **Groups**: put tags in groups ("People", "Places", "Styles"…) and they're listed under the group's name in the left panel, with the rest under **Other tags**. Drag a tag onto a group to file it; groups can be renamed, colored, moved up and down, and folded.
  - **Merge**: drag one tag onto another, or use **Merge…**, and the items of both end up with one tag. Renaming a tag to the name of another asks whether to merge them. Ctrl+Z undoes it.
  - Clicking a tag in the left panel shows its own right panel: name, favorite, color (7 colors or any other), group, notes, cover, the tags it **often goes with**, and export, merge and delete.
  - **Manage Tags…** (in the Tags sort menu or a tag's right-click menu) lists every tag in a table: color, favorite, group, how many items and when it was last used. Select several (Shift or Ctrl/⌘+click) to color, group, favorite, merge or delete them at once; **Unused only** finds tags no item has.
  - Tag lists can be sorted **A–Z** or by **number of items**, the same everywhere.
  - Adding tags suggests some: **Recent**, **Suggested** (tags that often go with the ones the item has, and tags of pictures that look like it) and **All tags**. **T** opens the tag box for the selection.
- **Tag filter, more precise.** In the Tags filter each tag cycles through *with* (✓), *without* (a red box, the name dimmed) and off: click to go forward, Shift+click or right-click to go back. Find items with "cars" but without "red". The menu now goes down to the bottom of the window, keeps its search and buttons at the top, and filters by **number of tags** too (no tags, exactly 1, fewer than 3…).
- **Smart Bins know tags better**: rules for a tag's **group**, **color**, **favorite tags**, the **number of tags**, and a link's **site**.
- **List view** (**L**, or the new button next to the grid): one row per item, with columns you choose (the button at the end of the headings, or a right-click on them): name, type, size, dimensions, rating, tags, folders, dates and more. Click a heading to sort, drag its edge to resize. Rows are **tall** (with a thumbnail, then the folders and the tags) or **short** (**J**, or Ctrl/⌘+wheel).
- **PDFs** are items like any other:
  - The gallery shows the first page (or any page you choose as the cover), with the number of pages.
  - In the single view the PDF is read right there, page after page: **page thumbnails**, previous/next and a page box, **zoom** (fit width, fit page, 100%, +/−, Ctrl/⌘+wheel), **rotate** (R), **one page or two side by side** (with the cover on its own, like a book, or paired with page 2; the choice is kept for every PDF), **find in the PDF** (⌘F / Ctrl+F, with every match marked), selectable text to copy, **use this page as the cover** and **open in the default app**. Page Up/Page Down and Space go page by page.
  - Long PDFs full of pictures (hundreds of pages) stay quick: pages are drawn as you reach them, the ones on screen first, and the ones far behind give their memory back.
  - The search box also finds words inside PDFs. The text is read once per PDF and kept next to it, so your other computers don't read it again.
  - The right panel shows pages, page size (A4, Letter…), title and author. A PDF locked with a password shows a lock and can be opened with its password (not kept); a damaged one says so.
- **Web links** are items too: **New → Add Link…**, or paste or drop a link. Collector reads the page and keeps its title, description, picture and icon, so the gallery shows a card (with the picture, or the site's icon and title). A link to a picture, a video or a PDF still saves the file itself, and YouTube still becomes a video.
  - In the single view: the picture, title, description and address, **Open in Browser**, **Copy Link**, **Refresh** (read the page again), and change, add or remove the picture. Double-click the title to rename it.
  - If the page can't be read (offline, blocked), the link is saved anyway and says so; **Try Again** is in the right panel and the right-click menu.
  - Dragging a link out of the app gives a link file (.webloc on a Mac, .url on Windows). Adding the same link twice keeps both and tells you.
- **Shortcuts**: **M** mosaic, **G** grid, **L** list, **E** single view; **C** clears the filters; **T** tags; **?** shows every shortcut on one sheet. Buttons' tooltips show their shortcut.
- **New** button at the top (it replaces Import): import files (Ctrl/⌘+I) or a folder, paste, a new text or a link.

### Changed
- The sort buttons are three bars (short to long, or long to short) instead of arrows. For dates the bars show age: **Newest first** goes from short to long.
- The color label chip in the filter bar has a circle; the Tags chip has a tag.
- In the right panel's list of computers, "this computer" is written under the name, where it no longer gets cut off.

### Fixed
- Buttons with short labels ("<3", "<5" in the Tags filter, and others) no longer break onto two lines.

### Compatibility
- **Update every computer that opens the catalog.** Older versions show tags made in 0.4.0 by a code instead of their name, and PDFs and links as broken items.
- The catalog's index is rebuilt once when 0.4.0 first opens it (it may take a moment on a large catalog). Tags with the same name are merged into one.

---

<!-- pt-BR -->
**Em português**

Etiquetas que você organiza, uma visualização em lista, PDFs e links da web, e atalhos para tudo.

### Novidades
- **Etiquetas com vida própria.** Uma etiqueta agora tem cor, marca de favorita, nota, capa e grupo, e renomear muda o nome em todo lugar de uma vez.
  - As **cores** aparecem na etiqueta no painel esquerdo, nos chips e na lista.
  - As **etiquetas favoritas** têm uma estrela logo depois do nome, e podem vir primeiro em todas as listas (**Favoritas no topo**, no menu de ordem ao lado de Etiquetas).
  - **Grupos**: ponha etiquetas em grupos ("Pessoas", "Lugares", "Estilos"…) e elas aparecem sob o nome do grupo no painel esquerdo, com o resto em **Outras etiquetas**. Arraste uma etiqueta para um grupo para colocá-la nele; grupos podem ser renomeados, coloridos, movidos para cima e para baixo e recolhidos.
  - **Juntar**: arraste uma etiqueta sobre outra, ou use **Juntar…**, e os itens das duas ficam com uma só. Renomear uma etiqueta com o nome de outra pergunta se quer juntá-las. Ctrl+Z desfaz.
  - Clicar numa etiqueta no painel esquerdo mostra o painel direito dela: nome, favorita, cor (7 cores ou qualquer outra), grupo, notas, capa, as etiquetas que **costumam vir juntas**, e exportar, juntar e excluir.
  - **Gerenciar etiquetas…** (no menu de ordem das etiquetas ou no menu do botão direito de uma etiqueta) mostra todas numa tabela: cor, favorita, grupo, quantos itens e quando foi usada pela última vez. Selecione várias (Shift ou Ctrl/⌘+clique) para colorir, agrupar, favoritar, juntar ou excluir de uma vez; **Só as sem uso** acha etiquetas que nenhum item tem.
  - As listas de etiquetas podem ser ordenadas **de A a Z** ou por **número de itens**, igual em todo lugar.
  - Ao adicionar etiquetas aparecem sugestões: **Recentes**, **Sugeridas** (etiquetas que costumam vir com as que o item já tem, e etiquetas de imagens parecidas) e **Todas as etiquetas**. **T** abre a caixa de etiquetas da seleção.
- **Filtro de etiquetas mais preciso.** No filtro Etiquetas cada etiqueta passa por *com* (✓), *sem* (um quadrado vermelho, o nome apagado) e desligada: clique para avançar, Shift+clique ou botão direito para voltar. Ache itens com "carros" mas sem "vermelho". O menu agora vai até o pé da janela, mantém a busca e os botões no topo, e filtra também pelo **número de etiquetas** (nenhuma, exatamente 1, menos de 3…).
- **Pastas inteligentes entendem melhor as etiquetas**: regras para o **grupo** da etiqueta, a **cor**, **etiquetas favoritas**, o **número de etiquetas** e o **site** de um link.
- **Visualização em lista** (**L**, ou o botão novo ao lado da grade): uma linha por item, com as colunas que você escolher (o botão no fim dos títulos, ou o botão direito neles): nome, tipo, tamanho, dimensões, estrelas, etiquetas, pastas, datas e mais. Clique num título para ordenar, arraste a borda para mudar a largura. As linhas são **altas** (com miniatura, depois as pastas e as etiquetas) ou **baixas** (**J**, ou Ctrl/⌘+roda).
- **PDFs** são itens como os outros:
  - A galeria mostra a primeira página (ou a que você escolher como capa), com o número de páginas.
  - No item único o PDF é lido ali mesmo, página após página: **miniaturas das páginas**, anterior/próxima e caixa de página, **zoom** (ajustar à largura, à página, 100%, +/−, Ctrl/⌘+roda), **girar** (R), **uma página ou duas lado a lado** (com a capa sozinha, como num livro, ou junto com a página 2; a escolha vale para todos os PDFs), **buscar no PDF** (⌘F / Ctrl+F, com todos os resultados marcados), texto selecionável para copiar, **usar esta página como capa** e **abrir no app padrão**. Page Up/Page Down e Espaço vão de página em página.
  - PDFs longos e cheios de imagens (centenas de páginas) continuam rápidos: as páginas são desenhadas conforme você chega nelas, as da tela primeiro, e as que ficaram longe devolvem a memória.
  - A busca também encontra palavras dentro dos PDFs. O texto é lido uma vez por PDF e guardado junto dele, então os outros computadores não leem de novo.
  - O painel direito mostra páginas, tamanho da página (A4, Carta…), título e autor. Um PDF trancado com senha mostra um cadeado e pode ser aberto com a senha (que não é guardada); um danificado avisa.
- **Links da web** também são itens: **Novo → Adicionar link…**, ou cole ou arraste um link. O Collector lê a página e guarda o título, a descrição, a imagem e o ícone, então a galeria mostra um cartão (com a imagem, ou o ícone e o título do site). Um link para uma imagem, um vídeo ou um PDF continua salvando o próprio arquivo, e o YouTube continua virando vídeo.
  - No item único: a imagem, o título, a descrição e o endereço, **Abrir no navegador**, **Copiar link**, **Atualizar** (ler a página de novo), e trocar, adicionar ou remover a imagem. Clique duas vezes no título para renomear.
  - Se não der para ler a página (sem internet, bloqueada), o link é salvo mesmo assim e avisa; **Tentar de novo** fica no painel direito e no menu do botão direito.
  - Arrastar um link para fora do programa gera um arquivo de link (.webloc no Mac, .url no Windows). Adicionar o mesmo link duas vezes mantém os dois e avisa.
- **Atalhos**: **M** mosaico, **G** grade, **L** lista, **E** item único; **C** limpa os filtros; **T** etiquetas; **?** mostra todos os atalhos numa folha. As dicas dos botões mostram o atalho.
- Botão **Novo** no topo (no lugar de Importar): importar arquivos (Ctrl/⌘+I) ou uma pasta, colar, um texto novo ou um link.

### Mudanças
- Os botões de ordem são três barras (da curta para a longa, ou o contrário) em vez de setas. Nas datas as barras mostram a idade: **Mais recentes primeiro** vai da curta para a longa.
- O chip de rótulo de cor na barra de filtros tem um círculo; o chip de Etiquetas tem uma etiqueta.
- Na lista de computadores do painel direito, "este computador" aparece embaixo do nome, onde não é mais cortado.

### Correções
- Botões com textos curtos ("<3", "<5" no filtro de Etiquetas, e outros) não quebram mais em duas linhas.

### Compatibilidade
- **Atualize todos os computadores que abrem o catálogo.** Versões anteriores mostram as etiquetas criadas na 0.4.0 com um código no lugar do nome, e PDFs e links como itens quebrados.
- O índice do catálogo é refeito uma vez quando a 0.4.0 o abre pela primeira vez (pode levar um momento num catálogo grande). Etiquetas com o mesmo nome viram uma só.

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
