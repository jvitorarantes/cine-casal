# The Original TV — versão web 📺

Site para assistir **canais ao vivo**, **filmes e séries** pelo navegador (PC, Android e iPhone) e **assistir junto, em sincronia**, com outras pessoas. É a versão web do aplicativo The Original TV; o mesmo servidor também atende os aplicativos **Original Juntos** (Android) e outros que usem as salas.

## O que tem

- **Ao vivo:** canais por categoria.
- **Filmes e séries:** fileiras por tema (Em alta, Lançamentos, Mais bem avaliados, Clássicos, Anos 90 e 2000, e uma por gênero), filtros de **Ano**, **Gênero** e **Idioma**, ficha com temporadas e episódios.
- **Buscar**, **Favoritos** e **Histórico** (com o episódio e o minuto onde parou; "Continuar assistindo").
- **Juntos:** crie uma sala (nome + código), passe o código ou o link (`/?sala=CÓDIGO`) e assistam em sincronia. **Não há limite de pessoas.**
  - Quem cria a sala escolhe o conteúdo e controla (play, pausa e avançar); os outros acompanham.
  - A cada 4 s a posição é corrigida se alguém ficar mais de 1,5 s fora de ponto.
  - Extras: ❤ (coração) e 💌 (cartinha).
  - Funciona entre este site, o app Android e a Roku, na mesma sala.
- Não há campo para colar links: tudo é escolhido pelo catálogo.

## Rodando

```bash
npm install
npm start          # http://localhost:3000
npm test           # testes do servidor (salas)
```

A porta pode ser alterada com `PORT`. Para usar de longe, publique em um serviço com WebSocket (Render, Railway, Fly.io...) com `npm start`. Serviços gratuitos "dormem" quando ficam parados; a primeira conexão pode levar até 1 minuto.

## Limites do navegador (importante)

- **Vídeo `http://` não toca.** O navegador bloqueia vídeo `http` em página `https` (conteúdo misto). O site avisa e indica o app Android/Roku. Em medições: todos os canais têm fonte `https`; cerca de 80% dos filmes/séries têm alguma fonte `https`.
- **Alguns canais HLS podem não tocar no PC** se o servidor do vídeo não liberar o navegador (CORS). No iPhone/Safari o HLS é nativo e costuma tocar. Quando uma fonte falha, o site tenta a próxima; o botão **Fonte** escolhe à mão.
- iPhone e navegadores em geral exigem um toque para iniciar o som; o site mostra "Toque para assistir junto".
- Não há troca de faixa de áudio/legenda no site (use **Versão: Dublado/Legendado**).

## Como funciona

```
public/
  index.html   página única
  data.js      lê as listas (canais, filmes/séries) e descobre os links de vídeo
  room.js      sala "juntos" (Socket.IO), mesmo protocolo do app Android
  player.js    player (HLS/MP4) e sincronia
  ui.js        telas
  style.css
server.js      servidor das salas (Express + Socket.IO)
```

Listas lidas diretamente pelo navegador:

- Canais: `https://canais-saimo.pages.dev/catalogo.txt`
- Filmes e séries: `https://filmes-saimo.pages.dev/` (`roku/indice.txt`, `roku/filtros-<cat>.txt`, `filmes-<L>.txt`, `series-<L>.txt`...)

Se os endereços mudarem, edite `CANAIS`/`FILMES` em `public/data.js`.

### Protocolo das salas (servidor)

`join { app:'tv', name, code, create, hostToken }` · `set-content` (só quem criou) → `content` · `control { action: play|pause|seek|tick, time }` → `sync` · `chat` · `heart` · `members` · `system`.
Conteúdo: `{k:'vod', title, season, episode, ...}`, `{k:'live', name}` ou `{k:'url', url}`.
O vídeo **não passa pelo servidor**: cada aparelho resolve e toca o seu próprio link.
O servidor ainda aceita o formato antigo de sala por link (`videoUrl`), por compatibilidade.
