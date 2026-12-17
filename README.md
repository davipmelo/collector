# Collector

Biblioteca pessoal e definitiva de referências visuais: fotos, vídeos, GIFs e qualquer asset criativo.

Inspirado no **Eagle** (organização), no **Lightroom Classic** (triagem, filtros e marcações) e no **Pinterest** (visualização em mosaico).

- Roda em **Windows e macOS**
- Guarda tudo em **resolução original**, sem nenhum downscale
- Organiza com pastas, pastas inteligentes, etiquetas, estrelas e filtros por cor, tipo, formato e mais
- Tem uma **IA local** opcional, que não envia nada para fora: **busca por significado** (descreva a imagem e ela encontra, mesmo sem etiqueta), sugestões de etiquetas, etiquetagem em lote e duplicados
- Mostra a galeria em mosaico, grade (com as imagens cortadas ou inteiras), lista ou nuvem de etiquetas
- Biblioteca sincronizada entre computadores via **Google Drive**, com proteção contra corrupção

**Versão atual: 0.7.1** · veja o [CHANGELOG](CHANGELOG.md)

## Documentação

- [Especificação do produto](docs/SPEC.md): o que o app faz
- [Arquitetura](docs/ARCHITECTURE.md): como ele é construído e por quê
- [Decisões](docs/DECISIONS.md): registro das decisões tomadas e seus motivos

## Instalar

Os instaladores de Windows e macOS são gerados automaticamente pelo GitHub quando uma versão é marcada (tag `v0.1.2`…). Eles aparecem em **Releases**. No Windows, prefira o `…_x64-setup.exe`. Não é preciso instalar mais nada: as bibliotecas da Microsoft que o app usa vão no instalador (o WebView2 já vem no Windows; se faltar, o instalador baixa).

Depois de instalado, o app **se atualiza sozinho**: ele verifica novas versões ao abrir e a cada hora e pergunta antes de instalar.

No macOS, como o app ainda não é assinado pela Apple, na primeira vez rode no Terminal:

```
xattr -cr /Applications/Collector.app
```

## Desenvolver

Requisitos: Node 22+, Rust estável e, no Windows, as Build Tools do Visual Studio.

```
npm install
npm run tauri dev      # abre o app em modo de desenvolvimento
npm run tauri build    # gera o instalador para o sistema atual
```

## Lançar uma versão

1. Atualize a versão em `package.json`, `src-tauri/Cargo.toml` e `src-tauri/tauri.conf.json`.
2. Descreva as mudanças no `CHANGELOG.md`.
3. Atualize também a "Versão atual" deste README.
4. Faça commit, crie a tag (`git tag v0.1.1`) e envie (`git push --tags`).

O GitHub publica a release com os instaladores, as assinaturas e o `latest.json`, que é o que os apps instalados leem para se atualizar.

No Windows, `scripts/windows-dlls.ps1` junta as DLLs que vão no instalador e `scripts/check-windows-dlls.ps1` interrompe o build se faltar alguma. Ao atualizar o `ort`, confira a versão do DirectML no primeiro.

### Chave de assinatura das atualizações

As atualizações são assinadas. A chave privada fica em `~/.tauri/collector.key` (sem senha) e também no secret `TAURI_SIGNING_PRIVATE_KEY` do repositório.

Para gravar o secret, use o Git Bash (`gh secret set TAURI_SIGNING_PRIVATE_KEY < ~/.tauri/collector.key`). Pelo PowerShell o valor ganha um caractere invisível (BOM) no começo e o build falha com "Invalid symbol 239". A chave pública está em `src-tauri/tauri.conf.json`.

**Guarde uma cópia da chave privada em lugar seguro.** Se ela for perdida, os apps já instalados não aceitarão novas atualizações e será preciso reinstalar manualmente.
