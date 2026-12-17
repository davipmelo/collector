# Arquitetura

## Tecnologia

- **Tauri 2**: app de desktop instalável para Windows e macOS
  - Tauri 2.12 (Rust) com os pacotes JavaScript `@tauri-apps/*` na mesma versão menor; a CI recusa versões diferentes
  - **Rust** para o trabalho pesado: importação, miniaturas, hash, análise de cor e banco de dados
  - Interface desenhada com **HTML/CSS/TypeScript** dentro da janela do app. É a mesma técnica usada por VS Code, Discord, Slack, Spotify e Figma. Não usa navegador nem internet.
- **SQLite** como índice local, para buscas e filtros instantâneos
- **GitHub Actions** gera os instaladores de Windows e macOS automaticamente

## Biblioteca

A biblioteca é uma **pasta** (`Collector.library`) dentro do Google Drive. No macOS ela pode aparecer como um único arquivo (pacote).

```
Collector.library/
├── items/
│   └── <id>/
│       ├── original.<ext>     ← arquivo original, intocado e imutável
│       └── thumb.jpg|png      ← miniatura até 720 px de largura (regenerável)
├── meta/
│   └── <dispositivo>/         ← cada computador grava SÓ na sua pasta
│       └── ops-00001.jsonl    ← registro de alterações (tags, estrelas, pastas...), novo arquivo a cada 8 MB
├── snapshots/                 ← backups periódicos do estado completo
└── library.json               ← identificação e versão da biblioteca
```

O índice SQLite fica **fora do Drive**, na pasta local do app em cada computador. Ele é só um cache e pode ser reconstruído a partir da biblioteca a qualquer momento.

## Por que não um arquivo único

1. **Tamanho**: com originais dentro, o arquivo teria dezenas ou centenas de GB, e o Drive reenviaria tudo a cada alteração.
2. **Corrupção**: bancos de dados em pastas sincronizadas corrompem quando o Drive copia no meio de uma gravação, ou quando dois computadores gravam o mesmo arquivo. É o motivo de a Adobe proibir o catálogo do Lightroom em nuvem.

## Por que isso é seguro

- **Originais são imutáveis**: escritos uma vez e nunca reescritos.
- **Nenhum arquivo é escrito por dois computadores**: cada computador só acrescenta registros no seu próprio log. O Drive nunca vê conflito.
- **Mesclagem determinística**: cada computador lê os logs de todos e chega ao mesmo estado. Se houver edições concorrentes no mesmo campo, vale a mais recente.
- **Escrita atômica**: grava num arquivo temporário e renomeia, para que um arquivo nunca fique pela metade.
- **Snapshots** periódicos e lixeira permitem voltar atrás.
- Os dois computadores abertos ao mesmo tempo funcionam normalmente: as alterações de um aparecem no outro quando o Drive sincroniza.

## Código

| Parte | Onde | O que faz |
|---|---|---|
| Biblioteca e sincronização | `src-tauri/src/library.rs` | Logs por dispositivo, mesclagem, índice SQLite, snapshots |
| Importação | `src-tauri/src/importer.rs` | Cópia byte a byte, hash SHA-256, duplicatas |
| Mídia | `src-tauri/src/media.rs` | Decodificação, miniaturas, EXIF, hash perceptual |
| Cor | `src-tauri/src/color.rs` | Paleta (k-means em Lab), famílias de cor, brilho |
| IA local | `src-tauri/src/ai.rs`, `src/ai.ts` | SigLIP 2 So400m (ONNX) neste computador, imagens na placa de vídeo (DirectML/CoreML, volta ao processador): embeddings, classificador por etiqueta de Etiquetar e busca por significado |
| Área de transferência | `src-tauri/src/clip.rs` | Colar e copiar, baixar originais de links |
| Exportação | `src-tauri/src/export.rs` | ZIP com os originais, sem compressão |
| Arrastar e soltar | `src/drop.ts` | Drop HTML5: links do navegador e arquivos enviados em blocos |
| Atualizações | `src/updater.ts` | Verifica ao abrir e a cada hora; baixa, instala e reinicia |
| Ícones | `src/icons.tsx` | Phosphor; único ponto para trocar o conjunto |
| Interface | `src/` | React + TypeScript: mosaico virtualizado, visualizador, filtros, painéis |

Formatos que o Rust não decodifica (vídeos, AVIF, HEIC, SVG) ganham a prévia gerada pelo próprio navegador interno do app (`src/clientMedia.ts`).

## Requisito do Google Drive

A pasta da biblioteca deve estar **disponível offline**: modo "Espelhar arquivos", ou a pasta marcada como offline no modo "Streaming".
