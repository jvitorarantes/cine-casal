# The Original TV para Roku (v4.2.20 — design 2.0)

Código-fonte do app Roku (BrightScript / SceneGraph). Para instalar: compacte o **conteúdo** desta pasta
(`manifest`, `source`, `components`, `images`, `fonts` na raiz do zip) e envie pelo modo desenvolvedor da Roku.

```bash
cd roku && zip -qr -X ../TheOriginalTV-Roku.zip manifest source components imagesNovidades da 4.2.4: o botão "Próximo episódio" não usa mais o símbolo ▲, que a fonte do Roku não tem e aparecia quebrado.

Novidades da 4.2.20: canais ao vivo voltam a funcionar, lendo a lista M3U que você enviou (hospedada em cine-casal.onrender.com/listas/canais.m3u). Filmes e séries continuam sem fonte, pois essa lista ainda está fora do ar.

Novidades da 4.2.19: as listas de canais e de filmes/séries agora vêm de mix-canais.pages.dev e mix-filmes.pages.dev (quem tinha as antigas é migrado sozinho).

Novidades da 4.2.18: os Top 10 não repetem mais títulos — só um de cada.

Novidades da 4.2.17: "Continuar assistindo" e Assistidos ordenados do mais recente para o mais antigo; o último assistido é gravado ao começar o episódio e a cada 2 s (e o histórico também vai para arquivo), para não sumir ao sair do app; no fim do episódio passa para o próximo e, acabando a temporada, para o episódio 1 da seguinte (também pelo botão Próximo episódio).

Novidades da 4.2.16: removidos o favoritar pelo * no painel Canais (favoritar é por Direita > Favoritar, ou segurando OK no canal) e a faixa de diagnóstico.

Novidades da 4.2.15: na lista do painel Canais, Direita abre a mesma tela do "segurar OK" (Favoritar, Trocar fonte, Guia...) para o canal em foco, sem precisar abrir o canal antes; o * continua favoritando direto.

Novidades da 4.2.14: na pesquisa de canais os resultados aparecem ao lado do teclado a cada letra digitada, já clicáveis (Direita no teclado vai para os resultados, OK assiste, * favorita, Esquerda volta ao teclado); teclas que o controle entrega só ao soltar (OK, *) passam a funcionar em todo o painel.

Novidades da 4.2.13 (diagnóstico): a faixa amarela agora mostra também se a tecla foi apertada ou solta; no teclado da pesquisa o OK passa a digitar mesmo quando o controle só entrega o OK ao soltar.

Novidades da 4.2.12 (versão de diagnóstico): uma faixa amarela no rodapé do painel de canais mostra a última tecla recebida, a área e a pesquisa, para achar por que o teclado e o favorito falham.

Novidades da 4.2.11: o vídeo some enquanto você digita a pesquisa de canais (ele ficava por cima do teclado); a tecla * (ou Replay) na lista de canais favorita e desfavorita o canal na hora, com aviso na tela, sem abrir menu.

Novidades da 4.2.10: a pesquisa de canais usa um teclado próprio (letras, números, espaço, apagar, limpar e VER) no lugar da lista, sem sobrepor o vídeo; a prévia mostra quantos canais combinam.

Novidades da 4.2.9: cada canal do painel Canais mostra um coração vazio (não favorito) ou um coração vermelho cheio (favorito).

Novidades da 4.2.8: a pesquisa de canais usa um teclado na própria tela (à direita do painel, OK ou Baixo na aba Pesquisar) e a lista filtra a cada letra; o rodapé explica como favoritar (tecla * em um canal, "Favoritar").

Novidades da 4.2.7: o painel Canais ganhou a aba Pesquisar, antes das categorias (OK abre o teclado; acha o canal por parte do nome, sem se importar com acento; Esquerda/Direita trocam de aba).

Novidades da 4.2.6: o painel Canais tem sempre a aba Favoritos (só de canais, separada dos filmes e séries favoritos), mesmo vazia.

Novidades da 4.2.3: corrige o app que não abria na 4.2.2 (um nome reservado do BrightScript, `pos`, usado como parâmetro). O resto é igual à 4.2.2.

Novidades da 4.2.2: ao abrir uma série que você já começou, o botão vira "Continuar T4:E3 12:34" e o episódio fica destacado ("CONTINUAR 12:34") na fileira, que já abre nele; o ponto é gravado num registro próprio desde o início do episódio e a cada 5 s, e o player pula para o segundo exato mesmo que o Roku ignore o ponto de partida.

Novidades da 4.2.1: o progresso (episódio, temporada, minuto e segundo) agora é gravado num arquivo do aparelho, sem o limite pequeno do registro do Roku, que enchia e recusava a gravação por episódio (só o histórico da série era salvo); o registro continua como cópia de reserva. 

Novidades da 4.2.0: aba Natal em Filmes e séries (filmes e séries natalinos, do mais recente ao mais antigo, busca por palavra inteira no título); tema de Natal (vermelho, dourado e verde-escuro no lugar do roxo, e "Feliz Natal" na Início de 1º de dezembro a 6 de janeiro); Próximo episódio no player agora é Cima (seleciona o botão) e depois OK; o progresso ("Continuar assistindo") passou a ser gravado com limite de 30 títulos e com nova tentativa quando o registro do Roku enche, o que provavelmente impedia salvar onde parou.

Novidades da 4.1.3: tocar num título de "Continuar assistindo" (Início, Minha lista, Filmes e séries) retoma direto, no episódio e no minuto:segundo em que parou, em filmes e séries; o botão "Continuar" da ficha mostra o episódio e o tempo (ex.: T2:E5 · 12:34) e aparece a partir de 5 s assistidos.

Novidades da 4.1.2: de volta a aba "Assistidos" no menu lateral (canais, filmes e séries que você já viu), entre Minha lista e Pesquisa.

Novidades da 4.1.1: Filmes e séries não corta mais as fileiras de capas (a grade passou a mostrar 3 fileiras, porque as abas e os filtros são baixos e a janela ficava curta).

Novidades da 4.1.0 (paridade com o Android 2.0.4): menu lateral com "Filmes e séries" unificado; dentro, abas Filmes, Séries, Doramas, Infantil (Animes, Novelas e Novelinhas ficam como abas extras, quando a lista traz); fileiras "Top 10 · …" com o número do ranking no canto da capa (Em alta, Lançamentos, Mais bem avaliados, Clássicos, décadas e gêneros, vindos do acervo real); último cartão "Ver mais de <gênero>" abre a lista completa filtrada; tela "Carregando títulos…" na abertura (some quando canais e destaques chegam, no máximo 15 s). A gaveta de canais do Ao vivo já tinha categorias e programação. Não testado em aparelho Roku.

Novidades da 4.0.2: Voltar na TV ao vivo em tela cheia agora sai do canal e vai para o Início (antes recriava a tela de canais e ficava saindo e voltando).

Novidades da 4.0.1 (desempenho e controle): menu lateral que só redesenha o que mudou, destaque da Home com menos camadas e sem baixar a mesma imagem de novo, destaque só após 0,5 s de foco parado, fileiras da Home limitadas (12 canais, 24 títulos por fileira) e menos leituras do registro ao montar a Home. Sem Roku para medir: ajustes por leitura do código.

Novidades da 4.0.0 (design 2.0, mesma identidade do Android 2.0.0):
- Menu lateral (Início, Filmes, Séries, Ao vivo, Minha lista, Pesquisa, Configurações) no lugar da barra superior. ◀ abre o menu, ▶ volta para a tela, OK escolhe.
- Paleta nova (fundo #090B12, destaque lilás), cartões 2:3 com título e "ano · gênero", cartão de destaque com eyebrow, título, dados e sinopse.
- Minha lista reúne "Continuar assistindo" e favoritos (a tela Histórico foi incorporada).
- Início é a tela de abertura (Ao vivo continua em Ajustes > "abrir em canal"). Ao vivo, player, Ficha, Guia, Listas e Addons seguem em tela cheia.
- Tudo o que já existia continua: player, perfis, listas M3U/Xtream, addons, Debrid, avanço acelerado, próximo episódio.

Limitações desta versão: não foi testada em aparelho Roku (só verificada com o compilador BrighterScript); a Ficha de detalhes ainda é o layout de tela cheia da 3.x, só com a paleta nova; os filtros do On Demand mantêm a estrutura de fileira de botões.

Novidades da 3.17.1: avançar/voltar acelerado ao segurar ◀ ▶ (10 s → 5 min), ▲ próximo episódio,
opções com episódio anterior e pular abertura, barra de dicas mais discreta.
