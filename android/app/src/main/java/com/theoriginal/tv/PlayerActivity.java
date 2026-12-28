package com.theoriginal.tv;

import android.app.Activity;
import android.net.Uri;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.PlayerView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class PlayerActivity extends Activity {
    private ExoPlayer player;
    private PlayerView view;
    private TextView aviso;
    private ProgressBar roda;
    private final List<String> urls = new ArrayList<>();
    private final List<String[]> cab = new ArrayList<>();   // referer, ua por fonte
    private int fonte = 0;
    private Data.Vod vod;
    private int temporada, episodio;
    private String modo;
    private boolean emTroca = false;
    private long retomar = 0;
    private final Runnable salvaPeriodico = new Runnable() {
        @Override public void run() { salvar(); Ui.main.postDelayed(this, 5000); }
    };

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        Data.init(this);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        FrameLayout raiz = new FrameLayout(this);
        raiz.setBackgroundColor(0xFF000000);
        view = new PlayerView(this);
        view.setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING);
        raiz.addView(view, new FrameLayout.LayoutParams(-1, -1));
        roda = new ProgressBar(this);
        raiz.addView(roda, new FrameLayout.LayoutParams(-2, -2, android.view.Gravity.CENTER));
        aviso = Ui.text(this, "", 15, 0xFFFFFFFF, true);
        aviso.setGravity(android.view.Gravity.CENTER);
        aviso.setPadding(Ui.dp(this, 24), Ui.dp(this, 24), Ui.dp(this, 24), Ui.dp(this, 24));
        raiz.addView(aviso, new FrameLayout.LayoutParams(-1, -2, android.view.Gravity.BOTTOM));
        setContentView(raiz);

        modo = getIntent().getStringExtra("modo");
        try {
            if ("canal".equals(modo)) {
                JSONObject o = new JSONObject(getIntent().getStringExtra("canal"));
                JSONArray a = o.getJSONArray("sources");
                for (int i = 0; i < a.length(); i++) {
                    JSONObject s = a.getJSONObject(i);
                    urls.add(s.getString("url"));
                    cab.add(new String[]{s.optString("referer"), s.optString("ua")});
                }
                iniciar();
            } else {
                vod = Data.Vod.from(new JSONObject(getIntent().getStringExtra("vod")));
                temporada = getIntent().getIntExtra("s", 0);
                episodio = getIntent().getIntExtra("e", 0);
                carregarVod();
            }
        } catch (Exception e) { finish(); }
    }

    private void carregarVod() {
        roda.setVisibility(View.VISIBLE);
        aviso.setText(vod.series ? vod.title + " · T" + temporada + " E" + episodio : vod.title);
        urls.clear(); cab.clear(); fonte = 0;
        final String pref = Data.prefIdioma();
        Ui.async(() -> vod.series ? Data.resolverEpisodio(Data.blocoSerie(vod), temporada, episodio, pref) : Data.resolverFilme(vod, pref), lista -> {
            if (isFinishing()) return;
            if (lista == null || lista.isEmpty()) { roda.setVisibility(View.GONE); aviso.setText("Nenhum link de vídeo encontrado."); return; }
            for (String u : lista) { urls.add(u); cab.add(new String[]{"", ""}); }
            long[] p = Store.progresso(vod, temporada, episodio);
            retomar = p[0] > 10000 && (p[1] <= 0 || p[0] < p[1] - 30000) ? p[0] : 0;
            iniciar();
        });
    }

    private void iniciar() {
        liberar();
        if (fonte >= urls.size()) { roda.setVisibility(View.GONE); aviso.setText("Não foi possível reproduzir. Tente outro título ou canal."); return; }
        String ref = cab.get(fonte)[0], ua = cab.get(fonte)[1];
        DefaultHttpDataSource.Factory f = new DefaultHttpDataSource.Factory()
            .setAllowCrossProtocolRedirects(true).setConnectTimeoutMs(15000).setReadTimeoutMs(20000)
            .setUserAgent(ua.isEmpty() ? "Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36" : ua);
        if (!ref.isEmpty()) { Map<String, String> h = new HashMap<>(); h.put("Referer", ref); f.setDefaultRequestProperties(h); }
        player = new ExoPlayer.Builder(this).setMediaSourceFactory(new DefaultMediaSourceFactory(f)).build();
        view.setPlayer(player);
        player.setMediaItem(MediaItem.fromUri(Uri.parse(urls.get(fonte))));
        player.addListener(new Player.Listener() {
            @Override public void onPlaybackStateChanged(int st) {
                if (st == Player.STATE_READY) { roda.setVisibility(View.GONE); aviso.setText(""); }
                else if (st == Player.STATE_BUFFERING) roda.setVisibility(View.VISIBLE);
                else if (st == Player.STATE_ENDED) fim();
            }
            @Override public void onPlayerError(PlaybackException e) {
                fonte++;
                aviso.setText("Tentando outra fonte…");
                iniciar();
            }
        });
        player.prepare();
        if (retomar > 0) { player.seekTo(retomar); retomar = 0; }
        player.setPlayWhenReady(true);
        Ui.main.removeCallbacks(salvaPeriodico);
        if (vod != null) Ui.main.postDelayed(salvaPeriodico, 5000);
    }

    private void salvar() {
        if (player == null || vod == null || emTroca) return;
        long pos = player.getCurrentPosition(), dur = player.getDuration();
        if (pos > 3000) Store.salvar(vod, temporada, episodio, pos, dur < 0 ? 0 : dur);
    }

    /** Fim do episódio: segue para o próximo; acabando a temporada, para a primeira da seguinte. */
    private void fim() {
        if (vod == null) return;
        Store.salvar(vod, temporada, episodio, 0, 0);
        if (!vod.series) { finish(); return; }
        emTroca = true;
        roda.setVisibility(View.VISIBLE);
        final int s0 = temporada, e0 = episodio;
        Ui.async(() -> Data.episodios(Data.blocoSerie(vod)), m -> {
            if (m == null) { finish(); return; }
            int ns = s0, ne = -1;
            List<Integer> l = m.get(s0);
            if (l != null) for (int x : l) if (x > e0) { ne = x; break; }
            if (ne < 0) {
                Integer prox = m.higherKey(s0);
                if (prox == null) { finish(); return; }
                ns = prox; ne = m.get(prox).get(0);
            }
            temporada = ns; episodio = ne;
            emTroca = false;
            carregarVod();
        });
    }

    private void liberar() {
        if (player != null) { player.release(); player = null; }
    }

    @Override public boolean dispatchKeyEvent(KeyEvent e) {
        if (e.getAction() == KeyEvent.ACTION_DOWN && player != null) {
            int k = e.getKeyCode();
            if (!view.isControllerFullyVisible() || k == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD || k == KeyEvent.KEYCODE_MEDIA_REWIND) {
                if (k == KeyEvent.KEYCODE_DPAD_RIGHT && vod != null) { player.seekTo(player.getCurrentPosition() + 15000); return true; }
                if (k == KeyEvent.KEYCODE_DPAD_LEFT && vod != null) { player.seekTo(Math.max(0, player.getCurrentPosition() - 15000)); return true; }
            }
        }
        return super.dispatchKeyEvent(e);
    }

    @Override protected void onStop() { super.onStop(); salvar(); if (player != null) player.pause(); }
    @Override protected void onDestroy() { Ui.main.removeCallbacks(salvaPeriodico); salvar(); liberar(); super.onDestroy(); }
}
