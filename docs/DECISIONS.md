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
