# The Original TV para Roku (v4.0.0 — design 2.0)

Código-fonte do app Roku (BrightScript / SceneGraph). Para instalar: compacte o **conteúdo** desta pasta
(`manifest`, `source`, `components`, `images`, `fonts` na raiz do zip) e envie pelo modo desenvolvedor da Roku.

```bash
cd roku && zip -qr -X ../TheOriginalTV-Roku.zip manifest source components imagesNovidades da 4.0.0 (design 2.0, mesma identidade do Android 2.0.0):
- Menu lateral (Início, Filmes, Séries, Ao vivo, Minha lista, Pesquisa, Configurações) no lugar da barra superior. ◀ abre o menu, ▶ volta para a tela, OK escolhe.
- Paleta nova (fundo #090B12, destaque lilás), cartões 2:3 com título e "ano · gênero", cartão de destaque com eyebrow, título, dados e sinopse.
- Minha lista reúne "Continuar assistindo" e favoritos (a tela Histórico foi incorporada).
- Início é a tela de abertura (Ao vivo continua em Ajustes > "abrir em canal"). Ao vivo, player, Ficha, Guia, Listas e Addons seguem em tela cheia.
- Tudo o que já existia continua: player, perfis, listas M3U/Xtream, addons, Debrid, avanço acelerado, próximo episódio.

Limitações desta versão: não foi testada em aparelho Roku (só verificada com o compilador BrighterScript); a Ficha de detalhes ainda é o layout de tela cheia da 3.x, só com a paleta nova; os filtros do On Demand mantêm a estrutura de fileira de botões.

Novidades da 3.17.1: avançar/voltar acelerado ao segurar ◀ ▶ (10 s → 5 min), ▲ próximo episódio,
opções com episódio anterior e pular abertura, barra de dicas mais discreta.
