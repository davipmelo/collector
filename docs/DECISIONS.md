# Registro de decisões

| Data | Decisão | Motivo |
|---|---|---|
| 2026-12-03 | Windows e macOS são obrigatórios | Requisito do usuário |
| 2026-12-03 | Biblioteca em pasta com logs por dispositivo, em vez de um arquivo único | Evitar corrupção e reenvio de arquivos gigantes pelo Google Drive |
| 2026-12-03 | Originais nunca são alterados | Preservar a resolução original e permitir baixar de novo |
| 2026-12-03 | Visualizações: só mosaico e imagem única | Grade e lista não agregam para o uso pretendido |
| 2026-12-03 | Vídeos e GIFs: opção entre hover e loop contínuo, sem áudio | Preferência do usuário |
| 2026-12-03 | Copiar e arrastar para fora do app (imagem e arquivo) | Uso em Canva e documentos de pré-produção |
| 2026-12-03 | Detecção de duplicatas e lixeira com restauração | Pedido do usuário |
| 2026-12-03 | Filtro por cor sem IA; IA semântica fica para o futuro | Prioridade do usuário |
| 2026-12-03 | Sem importação do Eagle | O usuário não usa o Eagle |
| 2026-12-03 | Interface em inglês; português depois | Preferência do usuário |
| 2026-12-03 | Tecnologia: Tauri 2 (Rust) + interface em React/TypeScript | App leve e rápido nos dois sistemas (confirmado pelo usuário) |
| 2026-12-03 | Visual: tema escuro cinza-chumbo com detalhes em degradê amarelo/dourado | Preferência do usuário: moderno, elegante e clean |
| 2026-12-03 | Versionamento a partir de 0.0.1; instaladores gerados pelo GitHub Actions a cada tag | Pedido do usuário |
| 2026-12-03 | Ctrl/Cmd+C copia a imagem; vídeos e GIFs animados saem como arquivo ou arrastando | O clipboard do sistema não guarda vídeo nem animação como imagem |
| 2026-12-03 | Visual flat com amarelo sólido #FFBB00, como o Effector; cinzas de fundo mantidos | Pedido do usuário: coerência com o Effector |
| 2026-12-03 | Ícones Phosphor, todos importados por `src/icons.tsx` | Mesmo conjunto do Effector; trocar de volta é mudar um arquivo |
| 2026-12-03 | `Delete` depende do contexto (pasta → sai da pasta, tag → tira a tag, resto → Lixeira); `Ctrl/Cmd+Delete` sempre Lixeira | Combina com como o usuário organiza; evita apagar sem querer |
| 2026-12-03 | Atualização automática pelo tauri-plugin-updater lendo `latest.json` das Releases; repositório público | Releases precisam ser legíveis sem login; atualizações assinadas com chave própria |
| 2026-12-03 | Soltar arquivos via HTML5 (não pelo drop nativo do Tauri) | Só assim imagens arrastadas do navegador chegam ao app; arquivos são enviados em blocos de 8 MB para um temporário |
| 2026-12-03 | Tags como entidade própria no log (`x: "tag"`, campo `live`) | Permite criar tags vazias, sincronizadas como o resto |
| 2026-12-03 | Exportação em ZIP sem compressão (stored) | Mídia já é comprimida; mais rápido e o original fica idêntico |
| 2026-12-04 | Ícone: caixa-arquivo amarela | Escolha do usuário entre opções de pin e de caixa |
| 2026-12-04 | PNG transparente aparece sobre o cinza dos tiles, sem xadrez | Preferência do usuário |
| 2026-12-04 | Recorte da capa só no painel direito | A capa só aparece ali |
| 2026-12-04 | Releases antigas ficam no GitHub | Manter o histórico documentado |
| 2026-12-04 | Arquivos idênticos são importados; o usuário decide em Possible Duplicates | Pedido do usuário: às vezes quer duplicatas |
| 2026-12-04 | Ao manter um item de um grupo de duplicatas, ele herda tags, pastas, estrelas e notas dos outros | Não perder organização |
| 2026-12-04 | Duplicatas: lista de grupos no mosaico, comparação grande na imagem única | Pedido do usuário: as duas formas |
| 2026-12-04 | Cor de fundo da galeria vale para o app todo (não por pasta) | Confirmado pelo usuário |
| 2026-12-04 | Dropdowns desenhados pelo app (componente Select), não o `<select>` do sistema | A lista do sistema ignora o tema no Windows |
| 2026-12-05 | Smart Bins como entidade no log (`x: "bin"`: name, rules, color, note, cover, coverPos, deleted); ficam dentro de "Smart Bins", no topo de Folders | Sincronizam como pastas; pedido do usuário (estilo Eagle) |
| 2026-12-05 | Nome de cada computador no log (`x: "device"`, campo `name`); começa com o nome do sistema | Renomeável e igual em todos os computadores |
| 2026-12-05 | Arrastar para fora gera cópias com o nome real (não hard links) | Editar o arquivo arrastado nunca altera o original do catálogo |
| 2026-12-05 | Amarelo só para o que precisa de destaque; evitar fundos amarelos | Pedido do usuário: regra geral daqui para frente |
| 2026-12-05 | Barra de filtros: busca ocupa o espaço livre, botões com tamanho fixo e Clear sempre visível | Nada muda de lugar ao filtrar |
| 2026-12-05 | 0.1.4 lançada como 0.2.0 | Pedido do usuário: atualização grande |
| 2026-12-06 | Galeria com `overflow-y: scroll` e `scrollbar-gutter: stable` | A barra de rolagem aparecendo e sumindo mudava a largura e fazia a grade tremer (loop a cada quadro) |
| 2026-12-06 | Trocar por versão maior = o arquivo novo entra como item próprio, herda tudo do antigo (campos, etiquetas, pastas, capas, `importedAt`) e o antigo vai para a Lixeira | Originais continuam imutáveis; nada se perde; um Ctrl+Z desfaz |
| 2026-12-06 | Busca por imagem: o Rust envia uma cópia de até 1200 px ao Google Lens, Bing, Yandex ou TinEye e abre a página de resultados; se falhar, copia a imagem e abre o site. No Google Lens, quem envia é o navegador: o app abre uma página local (`file://`, origem `null`, que o Lens aceita) que envia a imagem sozinha | Nenhum dos sites tem API pública de upload; o Google amarra os resultados à sessão de quem enviou ("pesquisa visual expirou" se o app enviar) |
| 2026-12-06 | Item do YouTube (`kind: "youtube"`): o original é a miniatura do vídeo (JPEG), o link fica em `sourceUrl`; toca no player `youtube-nocookie` | Nada de vídeo baixado; grade, cores e duplicados funcionam como numa imagem |
| 2026-12-06 | Item de texto (`kind: "text"`, `ext: "txt"`): o texto atual fica no log (campo `text`); `original.txt` guarda o texto de quando foi salvo | Editável e sincronizado sem reescrever arquivos; sai como .txt com o texto atual |
| 2026-12-06 | 0.3.0: índice schema 8 (coluna `text`) | Refeito uma vez a partir dos logs |
| 2026-12-06 | Cartão de texto: quadrado na grade; no mosaico, com a altura do texto (medida com o estilo do tema, no máximo 3× a largura) | Pedido do usuário: sem espaço vazio no mosaico |
| 2026-12-06 | Cartão de texto no mosaico: altura medida com o estilo do próprio cartão (até 3× a largura); cache pela fonte em uso; o cartão mostra e mede o mesmo trecho (até 10 000 caracteres) | O tema chega à página depois do layout e as fontes carregam tarde; medir o texto inteiro mas mostrar só parte deixava espaço vazio |
| 2026-12-06 | Arrastar itens: dentro da janela é um arrasto próprio do app (sem copiar nada); vira arrasto de arquivos do sistema só ao chegar na borda da janela; as cópias com nome são feitas fora da thread principal | Copiar os originais de muitos itens antes de cada arrasto travava o app, mesmo para soltar numa pasta |
| 2026-12-06 | 0.3.1: Esc volta pelos lugares visitados (pilha de até 50, com o item que estava em foco); voltar a um lugar já na pilha corta a pilha ali | Pedido do usuário: Esc como "voltar", não "ir para Todos os itens" |
| 2026-12-06 | Setas no mosaico pelo que está na tela (coluna ao lado, mesma altura) | Na ordem da lista o próximo item cai na coluna mais curta, então as setas pulavam colunas |
| 2026-12-06 | Modo de seleção (X): clique marca/desmarca; caixa de seleção só na grade | Pedido do usuário: Ctrl+clique perdia a seleção num deslize; no mosaico as alturas variadas deixam a caixa confusa |
| 2026-12-06 | Várias pastas/tags = `source.kind: "multi"` (pastas + tags, modo qualquer/todas), não salvo no catálogo | Só uma forma de ver; nada muda no log |
| 2026-12-06 | Saturação calculada da paleta já guardada (croma médio, √(C/40)), sem refazer o índice | Medido no catálogo real: mediana ~46, 90% ~72 numa escala 0–100 |
| 2026-12-06 | Shift ao soltar numa pasta = mover (tira da pasta aberta e, com subpastas visíveis, da subpasta onde o item está) | Padrão do Windows; arrastar sem Shift continua só adicionando |
| 2026-12-06 | Modo de seleção: só o clique desmarca; marcas sobrevivem a arrastar, clique direito, importar e trocar de lugar | Pedido do usuário: nunca perder a seleção sem querer |
| 2026-12-06 | Aparência sem Tom e sem amostras/cor exata: brilho, saturação e cor por matiz (+ tolerância, quantidade). Cinzas ficam fora do matiz (croma < 12) | Pedido do usuário: H, S, L, tolerância e quantidade cobrem tudo; o matiz sozinho não representa preto/branco/cinza, que ficam com brilho + saturação |
| 2026-12-06 | Contraste = desvio padrão do L* da paleta (ponderado pela parte de cada cor), /45 → 0–100 | Medido no catálogo real: mediana ~45, 90% ~66; vem da paleta já guardada, sem reanalisar |
| 2026-12-06 | Análise de cor versão 2 (`cv: 2`): k-means com 10 grupos; paleta = até 6 cores com ≥ 2% + até 3 destaques (≥ 0,4%, croma ≥ 25, ΔE ≥ 20 das já escolhidas); guarda `lo`/`hi` (L* nos percentis 3 e 97) e `chroma` (croma médio dos pixels). Contraste = hi − lo; saturação = √(chroma/40). "Qualquer quantidade" de uma cor = ≥ 0,4% | Pedido do usuário: um detalhe vermelho numa imagem branca sumia da paleta (corte de 2%), e contraste como "mais escuro vs. mais claro". Medido em 300 miniaturas: faixa p3–p97 mediana 68 (10%: 41, 90%: 90) |
| 2026-12-06 | Análise de cor versão 3: `lo`/`hi` medidos na miniatura inteira (720 px), cortando só 0,05% de cada ponta; contraste mostrado = (hi − lo)² × 100 | Um raio fino num céu preto dava contraste 2: no corte de 3% e na cópia de 96 px a linha sumia. Na miniatura a faixa tem mediana 92; o quadrado espalha o topo do controle (92 → 85, 81 → 66) |
| 2026-12-06 | Dois contrastes: de luz (acima) e de cor = distância média em a*b* entre dois pontos da imagem, pela paleta (Σ 2·sᵢ·sⱼ·Δab), √(d/40) → 0–100 | Pedido do usuário: um cartaz amarelo com letras vermelhas aparecia em "baixo contraste". Vem da paleta já guardada, sem reanalisar; no catálogo, mediana 7 → 42, 90% 17 → 65; o cartaz fica em 68 |
| 2026-12-06 | Itens antigos reanalisados uma vez, em segundo plano, a partir da miniatura (não do original), em lotes de 40; o catálogo só fica travado para listar e salvar cada lote; o resultado vai para o log e sincroniza | Não pesar no programa: a análise já usa uma cópia de 96 px, então a miniatura basta e é rápida; nenhum outro computador refaz |
| 2026-12-06 | 0.3.2: duplicatas por "impressão" (64 px cinza, bordas lisas cortadas só quando terminam numa quina nítida) + hashes de borda de 512 bits no melhor de 9 cortes; três sensibilidades; impressões só no índice local | Pedido do usuário: duplicatas óbvias ficavam de fora (faixas pretas mudavam a proporção, cortes desalinhavam, o brilho diferente de uma cópia P&B a barrava). Testado no catálogo real: Rigorosa 2 grupos, Normal 4, Ampla 12 (alguns só parecidos). Primeira busca lê ~2.100 miniaturas uma vez (~30 s); depois ~1 s |
| 2026-12-06 | Sem "zoom" (cópia ampliada e recortada) nas duplicatas | Testado: trazia paisagens com neblina só parecidas e não achava o par P&B regradado que motivou a ideia |
| 2026-12-07 | 0.4.0: etiqueta como entidade (`x: "tag"`, id de 32 hex; campos name, color, fav, note, group, cover, coverPos, keep, lastUsed, deleted); o item guarda `tag:<id>`. Etiquetas antigas usam o nome como id | Renomear sem reescrever itens; nada a migrar nos logs |
| 2026-12-07 | Etiquetas com o mesmo nome (sem diferenciar maiúsculas) são juntadas sozinhas na que tem o menor id, fora do histórico | Dois computadores podem criar "carros" ao mesmo tempo, offline |
| 2026-12-07 | Grupos de etiquetas (`x: "tgroup"`: name, color, order, deleted); uma etiqueta fica em no máximo um grupo | Simples de mostrar no painel esquerdo; pedido do usuário |
| 2026-12-07 | Ordem das etiquetas (A–Z ou por itens, favoritas no topo) é uma preferência global, igual em todas as listas | Pedido do usuário |
| 2026-12-07 | Filtro de etiquetas em três estados (com, sem, desligado); sem atalhos 1–9 para etiquetas | Pedido do usuário; 1–5 já são estrelas |
| 2026-12-07 | Lista: altura de linha 26 ou 64 px (J); colunas e larguras salvas nas preferências | Duas alturas cobrem "ver muito" e "ver as miniaturas" |
| 2026-12-07 | PDF lido no webview com pdf.js (carregado só quando preciso): capa, páginas, título, autor e texto; texto em `items/<id>/text.txt` e na tabela local `doc_text` (no máximo 300 mil caracteres) | O Rust não desenha PDF; o texto lido por um computador serve aos outros pela pasta sincronizada |
| 2026-12-07 | Visualizador de PDF próprio (páginas desenhadas só perto da tela, camada de texto do pdf.js, busca com marcas), não o leitor do sistema | Controles no item único, iguais em Mac e Windows; "Abrir no app padrão" para o resto |
| 2026-12-07 | Senha de PDF trancado só para mostrar agora, nunca guardada | Não guardar segredos no catálogo |
| 2026-12-07 | Link (`kind: "link"`, `ext: "url"`): o original é um atalho InternetShortcut (o hash pega links repetidos); `media` guarda site, descrição, ícone (PNG ≤ 64 px), título e erro; a imagem vem de og:image | Link é um item comum (etiquetas, pastas, filtros); a página pode sumir, o cartão fica |
| 2026-12-07 | Link para arquivo (imagem, vídeo, PDF) salva o arquivo; YouTube continua item de vídeo; página que não abre vira link com aviso | Não perder o que a pessoa colou |
| 2026-12-07 | Vimeo dentro do app não está nos planos | Decisão do usuário |
| 2026-12-07 | 0.4.0: índice schema 9 | Refeito uma vez a partir dos logs |
| 2026-12-07 | Ícone de ordem nas datas mostra idade (mais recentes primeiro = barras da curta para a longa); nas outras ordens segue o valor | Pedido do usuário: é o que se espera ao olhar o ícone |
| 2026-12-07 | PDF em uma ou duas páginas, com a capa sozinha ou junto; a escolha vale para todos os PDFs | Pedido do usuário; mais simples e previsível que por PDF |
| 2026-12-07 | Desenho de página de PDF espera o anterior no mesmo canvas terminar; até 2 novas tentativas sozinhas, depois um botão | O pdf.js recusa um canvas ainda em uso por um desenho cancelado: com o zoom mudando ao abrir, páginas ficavam só com o número |
| 2026-12-07 | Lista: coluna Tipo por padrão; nas linhas altas, pastas antes das etiquetas | Pedido do usuário |
| 2026-12-07 | PDF: no máximo 2 páginas desenhadas ao mesmo tempo, a pedida por último primeiro; página só é desenhada se fica perto da tela por 90 ms; canvas até 8 Mpx e densidade até 2×; páginas a mais de 1,5 tela devolvem a memória | Testado num PDF de 507 páginas e 98 MB: rolando rápido, as páginas da tela ficavam esperando as que passaram, e o WebKit ficava sem memória de canvas ("não deu para desenhar"). Agora aparecem em ~0,3 s e ficam só 4–11 páginas na memória |
| 2026-12-07 | Lista: todos os títulos e valores alinhados à esquerda; títulos de uma palavra (Adicionado, Criado) | Pedido do usuário |
| 2026-12-07 | 0.5.0: nuvem só de etiquetas; itens não são pontos do grafo, só aparecem quando pedidos (numa barra fixa embaixo: até 150 + "+N"; a partir de um item: até 24 parecidos) | Com milhares de itens as linhas item–etiqueta virariam um novelo inútil e pesado; a informação está em etiqueta com etiqueta |
| 2026-12-07 | 0.5.0: cores da nuvem por grupos (propagação de rótulos) numa paleta de 10 tons por tema, não pela cor de cada etiqueta | Com a cor da etiqueta quase tudo ficava no tom de destaque (no Hacker, tudo verde); grupos com cores diferentes deixam a nuvem legível e bonita de printar. "Cores das etiquetas" continua como opção |
| 2026-12-07 | 0.5.0: aparência da nuvem num painel próprio, guardada por computador (não no catálogo) | É gosto de quem olha, não dado do catálogo; outro computador pode preferir outro visual |
| 2026-12-07 | 0.5.0: Arrumar nunca muda nada sozinho; juntar etiquetas pede confirmação | Juntar não tem volta fácil numa etiqueta muito usada |
| 2026-12-07 | 0.5.0: itens das etiquetas escolhidas numa barra fixa embaixo, não num painel dentro da nuvem | O painel na nuvem cobria pontos e impedia clicar em outras etiquetas; a barra fica sempre no mesmo lugar |
| 2026-12-07 | 0.5.0: a câmera automática nunca aproxima mais que a nuvem do catálogo inteiro, e o tamanho dos pontos é relativo à maior etiqueta do catálogo | Assim o visual ajustado nas configurações fica proporcional em qualquer nuvem (pasta, etiqueta, filtro) |
| 2026-12-07 | 0.5.0: pontos numa cor marcante do tema e conexões num tom sutil dele (escolhíveis e lembrados por tema); a cor de destaque só marca o que está escolhido | Separar bem pontos de conexões deixa a nuvem legível; o destaque fica para a seleção |
| 2026-12-07 | 0.5.0: animações com molas (posição, câmera) e fades, sempre ligadas; etiquetas em comum formam anéis em volta das escolhidas, sem salvar posição | Fluidez de sistema; mola muda de rumo sem tranco quando se clica no meio de um movimento |
| 2026-12-07 | 0.5.0: "quantas conexões" em %, só no desenho; a arrumação usa sempre as 4 mais fortes por etiqueta | O slider responde na hora e não rearruma a nuvem enquanto se arrasta |
| 2026-12-07 | Ligação entre etiquetas = itens em comum; força = em comum / √(itens de A × itens de B); cada etiqueta guarda as 4 mais fortes; em catálogo grande (> 400 itens, > 60 etiquetas) exige 2 itens em comum | Mostra os grupos sem emaranhado; uma coincidência só não vira linha |
| 2026-12-07 | Clicar na nuvem usa o filtro de Etiquetas (Todas); a nuvem é calculada do lugar aberto com os outros filtros, sem os de etiqueta | A nuvem e a galeria ficam em sincronia, e escolher etiquetas não muda a nuvem embaixo |
| 2026-12-07 | Grafo e posições calculados num Web Worker (força com Barnes–Hut e colisão), uma vez, até assentar, e depois parado; posições do catálogo inteiro guardadas no localStorage por catálogo; outros lugares começam delas | Não pesar na janela; abrir na hora da segunda vez em diante; a etiqueta fica no mesmo lugar em todo lugar |
| 2026-12-07 | Desenho num canvas só, redesenhado só quando algo muda; nomes por tamanho, sem sobreposição; miniaturas do cache existente | DOM/SVG com milhares de pontos pesaria; sem laço de animação parado |
| 2026-12-07 | Aquecimento: 5 s depois de abrir o catálogo, no ocioso, carrega o código da nuvem e, se nunca foi calculada aqui, calcula o catálogo inteiro | Pedido do usuário (carregamento em segundo plano); custa uma vez |
| 2026-12-07 | Arrumar: pares com Jaccard ≥ 80% (e as duas com 2+ itens) sugeridos para juntar; etiquetas com 1 item; itens sem etiqueta | O lado útil de verdade da nuvem: manutenção das etiquetas |
| 2026-12-07 | Cores da nuvem lidas das variáveis do tema; acento só no que está escolhido (anel, chips, linhas até o painel de itens) | Seguir cada tema; amarelo só para destaque de verdade |
| 2026-12-07 | 0.5.0: etiquetas da nuvem não se arrastam (arrastar sempre anda pela nuvem); posições fixadas à mão saíram do código | Pedido do usuário: a função não fazia falta, e a arrumação fica sempre a do layout |
| 2026-12-07 | 0.5.0: ferramentas da nuvem recolhidas num botão com seta, abrem e fecham com animação; estado lembrado neste computador | Pedido do usuário: menos coisa sobre a nuvem, no clima do macOS |
| 2026-12-07 | 0.5.0: layout da nuvem = ForceAtlas2 (LinLog, gravidade forte, velocidade adaptativa, Barnes–Hut), sem "dissuade hubs"; peso das linhas = NPMI positivo × s/(s+2); até 12 linhas por etiqueta; etiquetas sem linha forte usam as fracas; escala pela mediana da distância ao vizinho mais próximo; posições de layouts antigos (algo ≠ 2) são descartadas | A força simples com 4 linhas por etiqueta e cosseno deixava hubs (Vibes) puxarem tudo e misturava os grupos; "dissuade hubs" jogava as etiquetas grandes para a borda |
| 2026-12-07 | 0.5.0: "Grandes × pequenos" mistura um raio único (0%) com o raio por √itens (100%); Tamanho 1,0 = o antigo 0,4 (faixa 0,25–4, ajustes salvos convertidos); brilho com opacidade e alcance separados; cor da luz suave escolhida por tema (padrão: a dos pontos, uma cor só, sem o rosa que tingia o Dark); paleta "Por afinidade" removida, junto com os grupos calculados | Pedidos do usuário: diferença de tamanho exagerada, pouca margem para diminuir, cast avermelhado no Dark, e a paleta por afinidade não ajudava |
| 2026-12-08 | 0.5.1: na nuvem, uma etiqueta que todos os itens mostrados têm (fora as escolhidas) se apaga | Pedido do usuário: com um resultado só ainda ficavam bolinhas acesas que, clicadas, davam o mesmo resultado |
| 2026-12-08 | 0.5.1: Número de etiquetas = Qualquer / Nenhuma + comparação (<, ≤, =, ≥, >) e número digitado; sem comparação, vale = | Pedido do usuário: filtrar exatamente os itens com poucas etiquetas; os botões fixos (1, <3, <5) não bastavam e saíam do menu |
| 2026-12-08 | 0.5.1: soltar itens na caixa de busca = filtro de Etiquetas com as etiquetas que todos eles têm (modo "todas"), limpando o texto | Pedido do usuário: ver os itens parecidos com uma seleção |
| 2026-12-08 | 0.5.1: sugestões de etiquetas somam pistas com pesos: vizinhos por etiquetas (Jaccard ponderado por raridade, top 40) ×2; importação ×1,5, pastas e site ×1 (fração dos outros itens dali); nome do arquivo/link ×2,5; pHash próximo ×1,5; × (1 − 0,5·fração do catálogo); corte em 0,12 | A versão anterior só via etiquetas que andam juntas e quase-duplicatas, então etiquetas enormes (Arte, Vibes) dominavam e itens sem etiqueta ficavam sem sugestão |
