# Collector

Biblioteca pessoal e definitiva de referências visuais: fotos, vídeos, GIFs e qualquer asset criativo.

Inspirado no **Eagle** (organização), no **Lightroom Classic** (triagem, filtros e marcações) e no **Pinterest** (visualização em mosaico).

- Roda em **Windows e macOS**
- Guarda tudo em **resolução original**, sem nenhum downscale
- Biblioteca sincronizada entre computadores via **Google Drive**, com proteção contra corrupção

**Versão atual: 0.0.2** · veja o [CHANGELOG](CHANGELOG.md)

## Documentação

- [Especificação do produto](docs/SPEC.md): o que o app faz
- [Arquitetura](docs/ARCHITECTURE.md): como ele é construído e por quê
- [Decisões](docs/DECISIONS.md): registro das decisões tomadas e seus motivos

## Instalar

Os instaladores de Windows e macOS são gerados automaticamente pelo GitHub quando uma versão é marcada (tag `v0.0.1`, `v0.0.2`…). Eles aparecem em **Releases**.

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
3. Faça commit, crie a tag (`git tag v0.0.2`) e envie (`git push --tags`).
