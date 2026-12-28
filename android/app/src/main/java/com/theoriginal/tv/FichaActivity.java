package com.theoriginal.tv;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONObject;

import java.util.List;
import java.util.Map;
import java.util.TreeMap;

public class FichaActivity extends Activity {
    private Data.Vod vod;
    private LinearLayout col, eps;
    private TreeMap<Integer, List<Integer>> mapa;
    private int temporada = 1;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        Data.init(this);
        try { vod = Data.Vod.from(new JSONObject(getIntent().getStringExtra("vod"))); } catch (Exception e) { finish(); return; }
        ScrollView sv = new ScrollView(this);
        sv.setBackgroundColor(Ui.BG);
        col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        sv.addView(col);
        setContentView(sv);
    }

    @Override protected void onResume() { super.onResume(); if (vod != null) montar(); }

    private void montar() {
        col.removeAllViews();
        ImageView capa = new ImageView(this);
        capa.setScaleType(ImageView.ScaleType.CENTER_CROP);
        capa.setBackgroundColor(Ui.SURF);
        col.addView(capa, new LinearLayout.LayoutParams(-1, Ui.dp(this, 220)));
        Ui.imagem(capa, vod.backdrop.isEmpty() ? vod.poster : vod.backdrop, 900);

        LinearLayout info = new LinearLayout(this);
        info.setOrientation(LinearLayout.VERTICAL);
        info.setPadding(Ui.dp(this, 16), Ui.dp(this, 12), Ui.dp(this, 16), Ui.dp(this, 24));
        col.addView(info);
        info.addView(Ui.text(this, vod.title, 22, Ui.TEXT, true));
        String sub = (vod.year.isEmpty() ? "" : vod.year + " · ") + (vod.series ? "Série" : "Filme");
        info.addView(Ui.text(this, sub, 13, Ui.MUTED, false));

        LinearLayout botoes = new LinearLayout(this);
        botoes.setPadding(0, Ui.dp(this, 12), 0, Ui.dp(this, 8));
        info.addView(botoes);

        final Store.Recent ult = Store.ultimo(vod);
        if (!vod.series) {
            long[] p = Store.progresso(vod, 0, 0);
            String rotulo = p[0] > 10000 ? "Continuar " + tempo(p[0]) : "Assistir";
            TextView assistir = Ui.chip(this, rotulo, true);
            assistir.setOnClickListener(x -> tocar(0, 0));
            botoes.addView(assistir);
        } else if (ult != null) {
            TextView c = Ui.chip(this, "Continuar T" + ult.s + " E" + ult.e + (ult.pos > 10000 ? " · " + tempo(ult.pos) : ""), true);
            c.setOnClickListener(x -> tocar(ult.s, ult.e));
            botoes.addView(c);
        }
        final TextView fav = Ui.chip(this, Store.favVod(vod) ? "Na minha lista" : "Minha lista", false);
        fav.setOnClickListener(x -> { Store.alternarVod(vod); fav.setText(Store.favVod(vod) ? "Na minha lista" : "Minha lista"); });
        LinearLayout.LayoutParams fp = new LinearLayout.LayoutParams(-2, -2);
        fp.leftMargin = Ui.dp(this, 8);
        botoes.addView(fav, fp);

        if (vod.series) {
            final TextView msg = Ui.text(this, "Carregando episódios…", 14, Ui.MUTED, false);
            info.addView(msg);
            final HorizontalScrollView hs = new HorizontalScrollView(this);
            hs.setHorizontalScrollBarEnabled(false);
            final LinearLayout temps = new LinearLayout(this);
            hs.addView(temps);
            eps = new LinearLayout(this);
            eps.setOrientation(LinearLayout.VERTICAL);
            info.addView(hs); info.addView(eps);
            Ui.async(() -> Data.episodios(Data.blocoSerie(vod)), m -> {
                if (m == null || m.isEmpty()) { msg.setText("Nenhum episódio encontrado para este título."); return; }
                mapa = m;
                info.removeView(msg);
                temporada = ult != null && m.containsKey(ult.s) ? ult.s : m.firstKey();
                desenharTemporadas(temps);
                desenharEpisodios();
            });
        }
    }

    private void desenharTemporadas(final LinearLayout temps) {
        temps.removeAllViews();
        for (final Map.Entry<Integer, List<Integer>> en : mapa.entrySet()) {
            TextView c = Ui.chip(this, "Temporada " + en.getKey(), en.getKey() == temporada);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-2, -2);
            lp.rightMargin = Ui.dp(this, 8); lp.topMargin = Ui.dp(this, 8);
            c.setOnClickListener(x -> { temporada = en.getKey(); desenharTemporadas(temps); desenharEpisodios(); });
            temps.addView(c, lp);
        }
    }

    private void desenharEpisodios() {
        eps.removeAllViews();
        List<Integer> l = mapa.get(temporada);
        if (l == null) return;
        for (final int e : l) {
            long[] p = Store.progresso(vod, temporada, e);
            String t = "Episódio " + e + (p[0] > 10000 ? "   ·   continuar " + tempo(p[0]) : "");
            TextView c = Ui.text(this, t, 15, Ui.TEXT, false);
            c.setPadding(Ui.dp(this, 14), Ui.dp(this, 12), Ui.dp(this, 14), Ui.dp(this, 12));
            c.setFocusable(true); c.setClickable(true);
            Ui.estilo(c, Ui.SURF, this);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
            lp.topMargin = Ui.dp(this, 6);
            final int s = temporada;
            c.setOnClickListener(x -> tocar(s, e));
            eps.addView(c, lp);
        }
    }

    private void tocar(int s, int e) {
        Intent i = new Intent(this, PlayerActivity.class);
        i.putExtra("modo", vod.series ? "serie" : "filme");
        i.putExtra("vod", vod.json().toString());
        i.putExtra("s", s); i.putExtra("e", e);
        startActivity(i);
    }

    static String tempo(long ms) {
        long s = ms / 1000;
        return s >= 3600 ? String.format("%d:%02d:%02d", s / 3600, (s % 3600) / 60, s % 60) : String.format("%d:%02d", s / 60, s % 60);
    }
}
