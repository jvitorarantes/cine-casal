package com.theoriginal.tv;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import androidx.recyclerview.widget.GridLayoutManager;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;

public class MainActivity extends Activity {
    private FrameLayout conteudo;
    private LinearLayout abas;
    private String atual = "";
    private int geracao = 0;   // descarta respostas de telas que já foram trocadas

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        Data.init(this);
        LinearLayout raiz = new LinearLayout(this);
        raiz.setOrientation(LinearLayout.VERTICAL);
        raiz.setBackgroundColor(Ui.BG);

        LinearLayout topo = new LinearLayout(this);
        topo.setGravity(Gravity.CENTER_VERTICAL);
        topo.setPadding(Ui.dp(this, 16), Ui.dp(this, 12), Ui.dp(this, 16), Ui.dp(this, 4));
        TextView marca = Ui.text(this, "THE ORIGINAL ", 18, Ui.TEXT, true);
        TextView tv = Ui.text(this, "TV", 18, Ui.ACCENT, true);
        topo.addView(marca); topo.addView(tv);
        raiz.addView(topo);

        HorizontalScrollView hs = new HorizontalScrollView(this);
        hs.setHorizontalScrollBarEnabled(false);
        abas = new LinearLayout(this);
        abas.setPadding(Ui.dp(this, 12), Ui.dp(this, 6), Ui.dp(this, 12), Ui.dp(this, 6));
        hs.addView(abas);
        raiz.addView(hs);

        conteudo = new FrameLayout(this);
        raiz.addView(conteudo, new LinearLayout.LayoutParams(-1, 0, 1f));
        setContentView(raiz);

        mostrar("canais");
    }

    @Override protected void onResume() {
        super.onResume();
        // volta do player/ficha: atualiza "continuar assistindo" e favoritos
        if (!atual.isEmpty() && !atual.equals("buscar") && !atual.equals("ajustes") && !atual.equals("canais")) mostrar(atual);
    }

    private void montarAbas() {
        abas.removeAllViews();
        String[][] t = {{"canais", "Ao vivo"}, {"filmes", "Filmes"}, {"series", "Séries"}, {"animes", "Animes"}, {"doramas", "Doramas"},
            {"novelas", "Novelas"}, {"kids", "Kids"}, {"buscar", "Buscar"}, {"ajustes", "Ajustes"}};
        for (final String[] x : t) {
            TextView c = Ui.chip(this, x[1], x[0].equals(atual));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-2, -2);
            lp.rightMargin = Ui.dp(this, 8);
            c.setOnClickListener(v -> mostrar(x[0]));
            abas.addView(c, lp);
        }
    }

    private void mostrar(String qual) {
        atual = qual;
        geracao++;
        montarAbas();
        conteudo.removeAllViews();
        View v;
        switch (qual) {
            case "canais": v = telaCanais(); break;
            case "buscar": v = telaBusca(); break;
            case "ajustes": v = telaAjustes(); break;
            default: v = telaCatalogo(qual); break;
        }
        conteudo.addView(v, new FrameLayout.LayoutParams(-1, -1));
    }

    private TextView aviso(String t) {
        TextView v = Ui.text(this, t, 15, Ui.MUTED, false);
        v.setGravity(Gravity.CENTER);
        v.setPadding(Ui.dp(this, 24), Ui.dp(this, 40), Ui.dp(this, 24), Ui.dp(this, 24));
        return v;
    }

    // ------------------------------------------------------------------ Ao vivo
    private String filtroCat = "Todos", filtroTxt = "";

    private View telaCanais() {
        final int g = geracao;
        final LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        final TextView msg = aviso("Carregando canais…");
        col.addView(msg);
        Ui.async(Data::canais, lista -> {
            if (g != geracao) return;
            col.removeView(msg);
            if (lista == null || lista.isEmpty()) {
                col.addView(aviso("Não foi possível carregar os canais.\nVerifique a internet e o endereço em Ajustes."));
                return;
            }
            montarCanais(col, lista);
        });
        return col;
    }

    private void montarCanais(LinearLayout col, final List<Data.Channel> todos) {
        final EditText busca = new EditText(this);
        busca.setHint("Buscar canal"); busca.setHintTextColor(Ui.MUTED); busca.setTextColor(Ui.TEXT);
        busca.setSingleLine(true); busca.setText(filtroTxt);
        busca.setBackground(Ui.caixa(Ui.SURF, 12, this));
        busca.setPadding(Ui.dp(this, 14), Ui.dp(this, 10), Ui.dp(this, 14), Ui.dp(this, 10));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
        lp.setMargins(Ui.dp(this, 16), Ui.dp(this, 6), Ui.dp(this, 16), Ui.dp(this, 6));
        col.addView(busca, lp);

        HorizontalScrollView hs = new HorizontalScrollView(this);
        hs.setHorizontalScrollBarEnabled(false);
        final LinearLayout cats = new LinearLayout(this);
        cats.setPadding(Ui.dp(this, 12), 0, Ui.dp(this, 12), Ui.dp(this, 6));
        hs.addView(cats);
        col.addView(hs);

        final LinkedHashSet<String> nomes = new LinkedHashSet<>();
        nomes.add("Todos"); nomes.add("Favoritos");
        for (Data.Channel c : todos) nomes.add(c.category);

        final RecyclerView rv = new RecyclerView(this);
        rv.setLayoutManager(new LinearLayoutManager(this));
        final Lista<Data.Channel> ad = new Lista<>(c -> canalLinha(), (v, ch, pos) -> canalBind(v, ch));
        rv.setAdapter(ad);
        col.addView(rv, new LinearLayout.LayoutParams(-1, 0, 1f));

        final Runnable filtrar = new Runnable() {
            @Override public void run() {
                List<Data.Channel> r = new ArrayList<>();
                String q = Data.normalizar(filtroTxt);
                for (Data.Channel c : todos) {
                    if (filtroCat.equals("Favoritos")) { if (!Store.favCanal(c.name)) continue; }
                    else if (!filtroCat.equals("Todos") && !c.category.equals(filtroCat)) continue;
                    if (!q.isEmpty() && !Data.normalizar(c.name).contains(q)) continue;
                    r.add(c);
                }
                ad.set(r);
            }
        };
        final Runnable[] desenhaCats = new Runnable[1];
        desenhaCats[0] = () -> {
            cats.removeAllViews();
            for (final String n : nomes) {
                TextView ch = Ui.chip(this, n, n.equals(filtroCat));
                LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(-2, -2);
                l.rightMargin = Ui.dp(this, 8);
                ch.setOnClickListener(x -> { filtroCat = n; desenhaCats[0].run(); filtrar.run(); });
                cats.addView(ch, l);
            }
        };
        desenhaCats[0].run();
        busca.addTextChangedListener(new TextWatcher() {
            public void beforeTextChanged(CharSequence s, int a, int b, int c) { }
            public void onTextChanged(CharSequence s, int a, int b, int c) { }
            public void afterTextChanged(Editable e) { filtroTxt = e.toString(); filtrar.run(); }
        });
        filtrar.run();
    }

    private View canalLinha() {
        LinearLayout l = new LinearLayout(this);
        l.setGravity(Gravity.CENTER_VERTICAL);
        l.setPadding(Ui.dp(this, 16), Ui.dp(this, 8), Ui.dp(this, 16), Ui.dp(this, 8));
        l.setFocusable(true); l.setClickable(true);
        l.setLayoutParams(new RecyclerView.LayoutParams(-1, -2));
        ImageView logo = new ImageView(this);
        logo.setId(1);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        logo.setBackground(Ui.caixa(Ui.SURF, 8, this));
        l.addView(logo, new LinearLayout.LayoutParams(Ui.dp(this, 56), Ui.dp(this, 40)));
        LinearLayout nomes = new LinearLayout(this);
        nomes.setOrientation(LinearLayout.VERTICAL);
        TextView n = Ui.text(this, "", 16, Ui.TEXT, true); n.setId(2); n.setSingleLine(true);
        TextView c = Ui.text(this, "", 12, Ui.MUTED, false); c.setId(3); c.setSingleLine(true);
        nomes.addView(n); nomes.addView(c);
        LinearLayout.LayoutParams np = new LinearLayout.LayoutParams(0, -2, 1f);
        np.leftMargin = Ui.dp(this, 12);
        l.addView(nomes, np);
        ImageView h = new ImageView(this);
        h.setId(4); h.setFocusable(true); h.setClickable(true);
        h.setPadding(Ui.dp(this, 8), Ui.dp(this, 8), Ui.dp(this, 8), Ui.dp(this, 8));
        l.addView(h, new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44)));
        l.setOnFocusChangeListener((v, f) -> v.setBackgroundColor(f ? Ui.FOCO : Color.TRANSPARENT));
        return l;
    }

    private void canalBind(View v, final Data.Channel ch) {
        Ui.imagem((ImageView) v.findViewById(1), ch.logo, 120);
        ((TextView) v.findViewById(2)).setText(ch.name);
        ((TextView) v.findViewById(3)).setText(ch.category);
        final ImageView h = (ImageView) v.findViewById(4);
        h.setImageResource(Store.favCanal(ch.name) ? R.drawable.ic_heart : R.drawable.ic_heart_off);
        h.setOnClickListener(x -> {
            Store.alternarCanal(ch.name);
            h.setImageResource(Store.favCanal(ch.name) ? R.drawable.ic_heart : R.drawable.ic_heart_off);
            if (filtroCat.equals("Favoritos")) mostrar("canais");
        });
        v.setOnClickListener(x -> {
            Intent i = new Intent(this, PlayerActivity.class);
            i.putExtra("modo", "canal");
            try {
                org.json.JSONObject o = new org.json.JSONObject();
                o.put("name", ch.name);
                org.json.JSONArray a = new org.json.JSONArray();
                for (Data.Src s : ch.sources) {
                    org.json.JSONObject so = new org.json.JSONObject();
                    so.put("url", s.url); so.put("referer", s.referer); so.put("ua", s.ua);
                    a.put(so);
                }
                o.put("sources", a);
                i.putExtra("canal", o.toString());
            } catch (Exception e) { return; }
            startActivity(i);
        });
    }

    // ------------------------------------------------------------------ Catálogo
    private View telaCatalogo(final String cat) {
        final int g = geracao;
        final FrameLayout box = new FrameLayout(this);
        final TextView msg = aviso("Carregando…");
        box.addView(msg);
        Ui.async(() -> Data.rows(cat), rows -> {
            if (g != geracao) return;
            box.removeView(msg);
            List<Data.Row> todas = new ArrayList<>();
            if (rows != null) {
                List<Data.Vod> cont = new ArrayList<>();
                for (Store.Recent r : Store.recentes()) if (r.v.cat.equals(cat)) cont.add(r.v);
                if (!cont.isEmpty()) todas.add(new Data.Row("Continuar assistindo", cont));
                List<Data.Vod> fav = new ArrayList<>();
                for (Data.Vod v : Store.favVods()) if (v.cat.equals(cat)) fav.add(v);
                if (!fav.isEmpty()) todas.add(new Data.Row("Minha lista", fav));
                todas.addAll(rows);
            }
            if (todas.isEmpty()) {
                box.addView(aviso("Não foi possível carregar o catálogo.\nVerifique a internet e o endereço em Ajustes."));
                return;
            }
            RecyclerView rv = new RecyclerView(this);
            rv.setLayoutManager(new LinearLayoutManager(this));
            final Lista<Data.Row> ad = new Lista<>(c -> fileiraView(), (v, row, pos) -> fileiraBind(v, row));
            ad.set(todas);
            rv.setAdapter(ad);
            box.addView(rv, new FrameLayout.LayoutParams(-1, -1));
        });
        return box;
    }

    private View fileiraView() {
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.VERTICAL);
        l.setLayoutParams(new RecyclerView.LayoutParams(-1, -2));
        TextView t = Ui.text(this, "", 17, Ui.TEXT, true);
        t.setId(1);
        t.setPadding(Ui.dp(this, 16), Ui.dp(this, 14), Ui.dp(this, 16), Ui.dp(this, 6));
        l.addView(t);
        RecyclerView rv = new RecyclerView(this);
        rv.setId(2);
        rv.setLayoutManager(new LinearLayoutManager(this, LinearLayoutManager.HORIZONTAL, false));
        rv.setPadding(Ui.dp(this, 10), 0, Ui.dp(this, 10), 0);
        rv.setClipToPadding(false);
        rv.setLayoutParams(new LinearLayout.LayoutParams(-1, Ui.dp(this, 214)));
        l.addView(rv);
        return l;
    }

    private void fileiraBind(View v, Data.Row row) {
        ((TextView) v.findViewById(1)).setText(row.title);
        RecyclerView rv = (RecyclerView) v.findViewById(2);
        Lista<Data.Vod> ad = new Lista<>(c -> posterView(), (pv, vod, pos) -> posterBind(pv, vod, row.title.startsWith("Top 10") ? pos + 1 : 0));
        ad.set(row.items);
        rv.setAdapter(ad);
    }

    private View posterView() {
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.VERTICAL);
        l.setFocusable(true); l.setClickable(true);
        l.setPadding(Ui.dp(this, 4), Ui.dp(this, 4), Ui.dp(this, 4), Ui.dp(this, 4));
        l.setLayoutParams(new RecyclerView.LayoutParams(Ui.dp(this, 118), -2));
        FrameLayout f = new FrameLayout(this);
        ImageView iv = new ImageView(this);
        iv.setId(1); iv.setScaleType(ImageView.ScaleType.CENTER_CROP);
        iv.setBackground(Ui.caixa(Ui.SURF, 8, this));
        iv.setClipToOutline(true);
        f.addView(iv, new FrameLayout.LayoutParams(Ui.dp(this, 110), Ui.dp(this, 165)));
        TextView rank = Ui.text(this, "", 13, Color.WHITE, true);
        rank.setId(3);
        rank.setBackground(Ui.caixa(Ui.ACCENT, 6, this));
        rank.setPadding(Ui.dp(this, 7), Ui.dp(this, 2), Ui.dp(this, 7), Ui.dp(this, 2));
        FrameLayout.LayoutParams rp = new FrameLayout.LayoutParams(-2, -2);
        rp.setMargins(Ui.dp(this, 6), Ui.dp(this, 6), 0, 0);
        f.addView(rank, rp);
        l.addView(f);
        TextView t = Ui.text(this, "", 12, Ui.TEXT, false);
        t.setId(2); t.setMaxLines(2); t.setEllipsize(android.text.TextUtils.TruncateAt.END);
        t.setPadding(Ui.dp(this, 2), Ui.dp(this, 4), 0, 0);
        l.addView(t);
        l.setOnFocusChangeListener((x, foco) -> x.setBackgroundColor(foco ? Ui.FOCO : Color.TRANSPARENT));
        return l;
    }

    private void posterBind(View v, final Data.Vod vod, int rank) {
        Ui.imagem((ImageView) v.findViewById(1), vod.poster, 240);
        ((TextView) v.findViewById(2)).setText(vod.title);
        TextView r = (TextView) v.findViewById(3);
        r.setVisibility(rank > 0 ? View.VISIBLE : View.GONE);
        r.setText(String.valueOf(rank));
        v.setOnClickListener(x -> abrirFicha(vod));
    }

    private void abrirFicha(Data.Vod v) {
        Intent i = new Intent(this, FichaActivity.class);
        i.putExtra("vod", v.json().toString());
        startActivity(i);
    }

    // ------------------------------------------------------------------ Busca
    private String ultimaBusca = "";

    private View telaBusca() {
        final int g = geracao;
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        final EditText busca = new EditText(this);
        busca.setHint("Buscar filmes e séries"); busca.setHintTextColor(Ui.MUTED); busca.setTextColor(Ui.TEXT);
        busca.setSingleLine(true); busca.setText(ultimaBusca);
        busca.setImeOptions(EditorInfo.IME_ACTION_SEARCH);
        busca.setInputType(InputType.TYPE_CLASS_TEXT);
        busca.setBackground(Ui.caixa(Ui.SURF, 12, this));
        busca.setPadding(Ui.dp(this, 14), Ui.dp(this, 10), Ui.dp(this, 14), Ui.dp(this, 10));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
        lp.setMargins(Ui.dp(this, 16), Ui.dp(this, 6), Ui.dp(this, 16), Ui.dp(this, 6));
        col.addView(busca, lp);
        final TextView msg = aviso("Digite para buscar.");
        col.addView(msg);
        final RecyclerView rv = new RecyclerView(this);
        rv.setLayoutManager(new GridLayoutManager(this, 3));
        final Lista<Data.Vod> ad = new Lista<>(c -> posterView(), (pv, vod, pos) -> posterBind(pv, vod, 0));
        rv.setAdapter(ad);
        col.addView(rv, new LinearLayout.LayoutParams(-1, 0, 1f));
        final Runnable[] pend = new Runnable[1];
        busca.addTextChangedListener(new TextWatcher() {
            public void beforeTextChanged(CharSequence s, int a, int b, int c) { }
            public void onTextChanged(CharSequence s, int a, int b, int c) { }
            public void afterTextChanged(Editable e) {
                ultimaBusca = e.toString();
                if (pend[0] != null) Ui.main.removeCallbacks(pend[0]);
                final String q = ultimaBusca.trim();
                pend[0] = () -> {
                    if (q.length() < 2) { ad.set(new ArrayList<>()); msg.setText("Digite para buscar."); msg.setVisibility(View.VISIBLE); return; }
                    msg.setText("Buscando…"); msg.setVisibility(View.VISIBLE);
                    Ui.async(() -> Data.buscar(q), r -> {
                        if (g != geracao || !q.equals(ultimaBusca.trim())) return;
                        List<Data.Vod> l = r == null ? new ArrayList<Data.Vod>() : r;
                        ad.set(l);
                        msg.setText("Nada encontrado."); msg.setVisibility(l.isEmpty() ? View.VISIBLE : View.GONE);
                    });
                };
                Ui.main.postDelayed(pend[0], 400);
            }
        });
        if (!ultimaBusca.trim().isEmpty()) busca.setText(ultimaBusca);
        return col;
    }

    // ------------------------------------------------------------------ Ajustes
    private View telaAjustes() {
        ScrollView sv = new ScrollView(this);
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setPadding(Ui.dp(this, 16), Ui.dp(this, 8), Ui.dp(this, 16), Ui.dp(this, 24));
        sv.addView(col);

        col.addView(Ui.text(this, "Listas", 18, Ui.TEXT, true));
        col.addView(Ui.text(this, "Endereço da lista de canais", 13, Ui.MUTED, false));
        final EditText ec = campo(Data.sp.getString("urlCanais", Data.PADRAO_CANAIS));
        col.addView(ec);
        col.addView(Ui.text(this, "Endereço da lista de filmes e séries", 13, Ui.MUTED, false));
        final EditText ef = campo(Data.sp.getString("urlFilmes", Data.PADRAO_FILMES));
        col.addView(ef);

        TextView salvar = Ui.chip(this, "Salvar endereços", true);
        salvar.setOnClickListener(x -> {
            Data.sp.edit().putString("urlCanais", ec.getText().toString().trim()).putString("urlFilmes", ef.getText().toString().trim()).apply();
            Data.limparCache();
            Ui.toast(this, "Endereços salvos.");
        });
        TextView padrao = Ui.chip(this, "Restaurar padrão", false);
        padrao.setOnClickListener(x -> {
            Data.sp.edit().remove("urlCanais").remove("urlFilmes").apply();
            Data.limparCache();
            mostrar("ajustes");
        });
        TextView limpar = Ui.chip(this, "Limpar cache das listas", false);
        limpar.setOnClickListener(x -> { Data.limparCache(); Ui.toast(this, "Cache limpo."); });
        for (TextView b : new TextView[]{salvar, padrao, limpar}) {
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-2, -2);
            lp.topMargin = Ui.dp(this, 10);
            col.addView(b, lp);
        }

        TextView t = Ui.text(this, "Idioma preferido dos filmes e séries", 18, Ui.TEXT, true);
        t.setPadding(0, Ui.dp(this, 24), 0, Ui.dp(this, 6));
        col.addView(t);
        final LinearLayout idi = new LinearLayout(this);
        col.addView(idi);
        final Runnable[] des = new Runnable[1];
        des[0] = () -> {
            idi.removeAllViews();
            String atualIdioma = Data.prefIdioma();
            for (final String[] o : new String[][]{{"dub", "Dublado"}, {"leg", "Legendado"}}) {
                TextView c = Ui.chip(this, o[1], o[0].equals(atualIdioma));
                LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-2, -2);
                lp.rightMargin = Ui.dp(this, 8);
                c.setOnClickListener(x -> { Data.sp.edit().putString("idioma", o[0]).apply(); des[0].run(); });
                idi.addView(c, lp);
            }
        };
        des[0].run();

        TextView ver = Ui.text(this, "The Original TV 3.0.0", 12, Ui.MUTED, false);
        ver.setPadding(0, Ui.dp(this, 28), 0, 0);
        col.addView(ver);
        return sv;
    }

    private EditText campo(String valor) {
        EditText e = new EditText(this);
        e.setText(valor); e.setTextColor(Ui.TEXT); e.setSingleLine(true);
        e.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        e.setBackground(Ui.caixa(Ui.SURF, 12, this));
        e.setPadding(Ui.dp(this, 14), Ui.dp(this, 10), Ui.dp(this, 14), Ui.dp(this, 10));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
        lp.setMargins(0, Ui.dp(this, 4), 0, Ui.dp(this, 12));
        e.setLayoutParams(lp);
        return e;
    }
}
