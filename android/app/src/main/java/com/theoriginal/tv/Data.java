package com.theoriginal.tv;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.security.MessageDigest;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;

/** Camada de dados: lê as listas (canais e filmes/séries) e descobre os links de vídeo. Mesmo formato do app web. */
final class Data {
    static final String[] CATS = {"filmes", "series", "animes", "doramas", "novelas", "kids"};
    static final String[] CAT_NOMES = {"Filmes", "Séries", "Animes", "Doramas", "Novelas", "Kids"};
    static final String PADRAO_CANAIS = "https://mix-canais.pages.dev/";
    static final String PADRAO_FILMES = "https://mix-filmes.pages.dev/";

    static Context app;
    static SharedPreferences sp;

    static void init(Context c) {
        if (app != null) return;
        app = c.getApplicationContext();
        sp = app.getSharedPreferences("tv", Context.MODE_PRIVATE);
    }

    static String base(String chave, String padrao) {
        String u = sp.getString(chave, padrao).trim();
        if (u.isEmpty()) u = padrao;
        if (!u.startsWith("http")) u = "https://" + u;
        if (!u.endsWith("/")) u += "/";
        return u;
    }
    static String canaisUrl() { return base("urlCanais", PADRAO_CANAIS); }
    static String filmesUrl() { return base("urlFilmes", PADRAO_FILMES); }

    // ------------------------------------------------------------ modelos
    static class Src { String url, referer = "", ua = ""; }
    static class Channel { String name, category = "Variedades", logo = ""; List<Src> sources = new ArrayList<>(); }
    static class Vod {
        String title = "", year = "", poster = "", backdrop = "", genres = "", letter = "", cat = "filmes";
        int yearInt; double rating; int pop; boolean series;
        JSONObject json() {
            try {
                JSONObject o = new JSONObject();
                o.put("title", title); o.put("year", year); o.put("poster", poster); o.put("backdrop", backdrop);
                o.put("letter", letter); o.put("cat", cat); o.put("series", series);
                return o;
            } catch (Exception e) { return new JSONObject(); }
        }
        static Vod from(JSONObject o) {
            Vod v = new Vod();
            v.title = o.optString("title"); v.year = o.optString("year"); v.poster = o.optString("poster");
            v.backdrop = o.optString("backdrop"); v.letter = o.optString("letter"); v.cat = o.optString("cat", "filmes");
            v.series = o.optBoolean("series");
            return v;
        }
    }
    static class Row { String title; List<Vod> items; Row(String t, List<Vod> i) { title = t; items = i; } }
    static class Filtros { List<String> generos = new ArrayList<>(); List<Vod> itens = new ArrayList<>(); }

    // ------------------------------------------------------------ rede + cache em disco
    private static final Map<String, String> mem = new HashMap<>();
    private static final Set<String> atualizando = new HashSet<>();

    private static File arq(String url) {
        try {
            byte[] h = MessageDigest.getInstance("SHA-1").digest(url.getBytes("UTF-8"));
            StringBuilder sb = new StringBuilder();
            for (byte b : h) sb.append(String.format("%02x", b));
            File d = new File(app.getCacheDir(), "listas");
            d.mkdirs();
            return new File(d, sb.toString());
        } catch (Exception e) { return new File(app.getCacheDir(), "x"); }
    }

    static String baixar(String url, int tentativas) {
        for (int i = 0; i < tentativas; i++) {
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(15000); c.setReadTimeout(30000);
                c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 12) TheOriginalTV/3");
                if (c.getResponseCode() == 200) {
                    InputStream in = c.getInputStream();
                    ByteArrayOutputStream o = new ByteArrayOutputStream();
                    byte[] b = new byte[16384]; int n;
                    while ((n = in.read(b)) > 0) o.write(b, 0, n);
                    in.close();
                    String t = o.toString("UTF-8");
                    if (!t.isEmpty() && t.charAt(0) == '\ufeff') t = t.substring(1);
                    if (!t.trim().isEmpty()) return t;
                }
            } catch (Exception e) { /* tenta de novo */ }
        }
        return "";
    }

    static synchronized String get(final String url) {
        String m = mem.get(url);
        if (m != null) return m;
        File f = arq(url);
        if (f.exists() && f.length() > 0) {
            try {
                java.io.FileInputStream in = new java.io.FileInputStream(f);
                ByteArrayOutputStream o = new ByteArrayOutputStream();
                byte[] b = new byte[16384]; int n;
                while ((n = in.read(b)) > 0) o.write(b, 0, n);
                in.close();
                String t = o.toString("UTF-8");
                mem.put(url, t);
                if (System.currentTimeMillis() - f.lastModified() > 10 * 60 * 1000 && atualizando.add(url)) {
                    new Thread(() -> {
                        String novo = baixar(url, 1);
                        if (!novo.isEmpty()) gravar(url, novo);
                        synchronized (Data.class) { atualizando.remove(url); }
                    }).start();
                }
                return t;
            } catch (Exception e) { /* baixa de novo */ }
        }
        String t = baixar(url, 3);
        if (!t.isEmpty()) { gravar(url, t); mem.put(url, t); }
        return t;
    }

    private static void gravar(String url, String t) {
        try {
            FileOutputStream o = new FileOutputStream(arq(url));
            o.write(t.getBytes("UTF-8"));
            o.close();
        } catch (Exception e) { /* sem cache */ }
    }

    static synchronized void limparCache() {
        mem.clear();
        File d = new File(app.getCacheDir(), "listas");
        File[] fs = d.listFiles();
        if (fs != null) for (File f : fs) f.delete();
        canais = null; indice = null; bases = null; filtros.clear(); fileiras.clear();
    }

    // ------------------------------------------------------------ canais
    private static final java.util.regex.Pattern RESTRITO = java.util.regex.Pattern.compile(
        "(^|[^a-z0-9])(adult|adulto|adultos|xxx|porn|porno|sexo|sex|erotic|erotico|erótico|hentai)([^a-z0-9]|$)|\\+18|18\\+");
    private static final String[] MORTOS = {"146.0.32.89", "governosptx.org", "desativado.invalid", "playercdnx.workers.dev",
        "45.162.64.114", "123flmsfree.com", "cloutteam.com", "praia13.com", "megaembed.com", "clickhost.xyz"};
    private static List<Channel> canais;

    private static void fechar(Channel c, List<Channel> out) {
        String t = (c.name + " " + c.category).toLowerCase(Locale.ROOT).replaceAll("adult\\s*swim", " ");
        if (RESTRITO.matcher(t).find()) return;
        List<Src> a = new ArrayList<>(), b = new ArrayList<>(), o = new ArrayList<>();
        for (Src s : c.sources) {
            if (s.url.isEmpty()) continue;
            String u = s.url.toLowerCase(Locale.ROOT);
            boolean morto = false;
            for (String m : MORTOS) if (u.contains(m)) { morto = true; break; }
            if (morto) continue;
            if (u.startsWith("https://")) { if (u.contains(".txt")) b.add(s); else a.add(s); } else o.add(s);
        }
        c.sources = new ArrayList<>(a); c.sources.addAll(b); c.sources.addAll(o);
        if (!c.sources.isEmpty()) out.add(c);
    }

    static synchronized List<Channel> canais() {
        if (canais != null && !canais.isEmpty()) return canais;
        String text = get(canaisUrl() + "catalogo.txt");
        List<Channel> out = new ArrayList<>();
        Channel cur = null; Src src = null;
        for (String raw : text.split("\n")) {
            String line = raw.trim();
            int i = line.indexOf(':');
            if (line.isEmpty() || line.startsWith("#") || i < 1) continue;
            String key = line.substring(0, i).trim().toLowerCase(Locale.ROOT);
            String val = line.substring(i + 1).trim();
            if (key.equals("canal")) {
                if (cur != null) fechar(cur, out);
                cur = new Channel(); cur.name = val; src = null;
            } else if (cur != null) {
                switch (key) {
                    case "categoria": cur.category = val; break;
                    case "logo": cur.logo = val; break;
                    case "fonte": src = new Src(); src.url = val; cur.sources.add(src); break;
                    case "referer": if (src != null) src.referer = val; break;
                    case "agente": if (src != null) src.ua = val; break;
                    default: break;
                }
            }
        }
        if (cur != null) fechar(cur, out);
        canais = out;
        return out;
    }

    // ------------------------------------------------------------ acervo
    private static Map<String, List<String>> indice;
    private static String capa = "https://image.tmdb.org/t/p/w185";
    private static final String CAPA_GRANDE = "https://image.tmdb.org/t/p/w780";
    private static String img(String p, String b) { return p == null || p.isEmpty() ? "" : p.startsWith("/") ? b + p : p; }

    static synchronized Map<String, List<String>> indice() {
        if (indice != null) return indice;
        String t = get(filmesUrl() + "roku/indice.txt");
        if (t.isEmpty()) t = get(filmesUrl() + "indice.txt");
        Map<String, List<String>> m = new HashMap<>();
        for (String raw : t.split("\n")) {
            String l = raw.trim();
            if (l.startsWith("capa:")) { capa = l.substring(5).trim(); continue; }
            if (l.isEmpty() || l.startsWith("#")) continue;
            String[] p = l.split("\t");
            if (p.length < 3) continue;
            List<String> ls = m.get(p[0]);
            if (ls == null) { ls = new ArrayList<>(); m.put(p[0], ls); }
            ls.add(p[1]);
        }
        indice = m;
        return m;
    }

    private static final Map<String, Filtros> filtros = new HashMap<>();
    static synchronized Filtros filtros(String cat) {
        Filtros f = filtros.get(cat);
        if (f != null) return f;
        indice();
        f = new Filtros();
        String t = get(filmesUrl() + "roku/filtros-" + cat + ".txt");
        for (String raw : t.split("\n")) {
            if (raw.startsWith("generos:")) {
                for (String g : raw.substring(8).trim().split(",")) if (!g.trim().isEmpty()) f.generos.add(g.trim());
                continue;
            }
            String[] p = raw.split("\t");
            if (p.length < 3 || p[0].isEmpty()) continue;
            Vod v = new Vod();
            v.title = p[0]; v.year = p[1]; v.yearInt = inteiro(p[1]);
            v.poster = img(p[2], capa); v.backdrop = img(p[2], CAPA_GRANDE);
            v.genres = p.length > 3 ? p[3].replace(" ", "") : "";
            v.rating = p.length > 5 ? decimal(p[5]) : 0; v.pop = p.length > 6 ? inteiro(p[6]) : 0;
            v.cat = cat; v.series = !cat.equals("filmes");
            f.itens.add(v);
        }
        if (!f.itens.isEmpty()) filtros.put(cat, f);
        return f;
    }

    static int inteiro(String s) { try { return Integer.parseInt(s.trim()); } catch (Exception e) { return 0; } }
    static double decimal(String s) { try { return Double.parseDouble(s.trim()); } catch (Exception e) { return 0; } }

    private static List<Vod> topo(List<Vod> l, Comparator<Vod> c, int n) {
        List<Vod> r = new ArrayList<>(l);
        Collections.sort(r, c);
        // um de cada título
        List<Vod> out = new ArrayList<>(); Set<String> vistos = new HashSet<>();
        for (Vod v : r) { if (vistos.add(normalizar(v.title))) out.add(v); if (out.size() >= n) break; }
        return out;
    }

    private static final Comparator<Vod> POP = (a, b) -> b.pop != a.pop ? Integer.compare(b.pop, a.pop) : Double.compare(b.rating, a.rating);
    private static final Comparator<Vod> NOTA = (a, b) -> b.rating != a.rating ? Double.compare(b.rating, a.rating) : Integer.compare(b.pop, a.pop);
    private static final Map<String, List<Row>> fileiras = new HashMap<>();

    static synchronized List<Row> rows(String cat) {
        List<Row> c = fileiras.get(cat);
        if (c != null) return c;
        Filtros f = filtros(cat);
        List<Row> out = new ArrayList<>();
        int cur = java.util.Calendar.getInstance().get(java.util.Calendar.YEAR);
        add(out, "Top 10 · Em alta", topo(f.itens, POP, 10), 5);
        add(out, "Lançamentos", topo(filtrar(f.itens, cur - 1, 9999, 0), POP, 40), 6);
        add(out, "Mais bem avaliados", topo(filtrarNota(f.itens, 7.5, 3), NOTA, 40), 6);
        List<Vod> cl = new ArrayList<>();
        for (Vod v : f.itens) if (v.yearInt > 0 && v.yearInt <= 1989 && v.rating >= 7) cl.add(v);
        add(out, "Clássicos", topo(cl, NOTA, 40), 6);
        add(out, "Anos 90", topo(filtrar(f.itens, 1990, 1999, 6.5), POP, 40), 6);
        add(out, "Anos 2000", topo(filtrar(f.itens, 2000, 2009, 6.5), POP, 40), 6);
        List<Row> gens = new ArrayList<>();
        for (int i = 0; i < f.generos.size(); i++) {
            List<Vod> l = new ArrayList<>();
            for (Vod v : f.itens) if (("," + v.genres + ",").contains("," + i + ",")) l.add(v);
            if (l.size() >= 20) gens.add(new Row(f.generos.get(i), l));
        }
        Collections.sort(gens, (a, b) -> Integer.compare(b.items.size(), a.items.size()));
        for (Row g : gens) add(out, g.title, topo(g.items, POP, 40), 6);
        fileiras.put(cat, out);
        return out;
    }
    private static void add(List<Row> out, String t, List<Vod> l, int min) { if (l.size() >= min) out.add(new Row(t, l)); }
    private static List<Vod> filtrar(List<Vod> l, int de, int ate, double nota) {
        List<Vod> r = new ArrayList<>();
        for (Vod v : l) if (v.yearInt >= de && v.yearInt <= ate && v.rating >= nota) r.add(v);
        return r;
    }
    private static List<Vod> filtrarNota(List<Vod> l, double nota, int pop) {
        List<Vod> r = new ArrayList<>();
        for (Vod v : l) if (v.rating >= nota && v.pop >= pop) r.add(v);
        return r;
    }

    // ------------------------------------------------------------ busca
    private static final Set<String> VAZIAS = new HashSet<>(java.util.Arrays.asList(
        "a", "o", "as", "os", "de", "da", "do", "das", "dos", "e", "em", "no", "na", "um", "uma", "the", "of", "and", "to", "in", "on"));

    static String normalizar(String s) {
        String n = Normalizer.normalize(s.toLowerCase(Locale.ROOT), Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        return n.replaceAll("[^a-z0-9]+", " ").trim();
    }

    private static String buscaLetra = "";
    private static List<String> buscaChaves = new ArrayList<>(), buscaLinhas = new ArrayList<>();

    static synchronized List<Vod> buscar(String q) {
        List<Vod> out = new ArrayList<>();
        List<String> palavras = new ArrayList<>();
        for (String w : normalizar(q).split(" ")) if (!w.isEmpty()) palavras.add(w);
        if (palavras.isEmpty()) return out;
        indice();
        String principal = palavras.get(0);
        for (String w : palavras) if (!VAZIAS.contains(w)) { principal = w; break; }
        String ini = principal.substring(0, 1);
        if (!ini.equals(buscaLetra)) {
            String t = get(filmesUrl() + "roku/busca-" + ini + ".txt");
            List<String> ch = new ArrayList<>(), li = new ArrayList<>();
            for (String raw : t.split("\n")) {
                int i = raw.indexOf('\t');
                if (i > 0) { ch.add(" " + raw.substring(0, i)); li.add(raw.substring(i + 1)); }
            }
            if (ch.isEmpty()) return out;
            buscaLetra = ini; buscaChaves = ch; buscaLinhas = li;
        }
        Set<String> vistos = new HashSet<>();
        for (int i = 0; i < buscaChaves.size() && out.size() < 120; i++) {
            boolean ok = true;
            for (String w : palavras) if (!buscaChaves.get(i).contains(" " + w)) { ok = false; break; }
            if (!ok) continue;
            String[] p = buscaLinhas.get(i).split("\t");
            if (p.length < 5) continue;
            Vod v = new Vod();
            v.title = p[0]; v.cat = p[1]; v.letter = p[2]; v.year = p[3]; v.yearInt = inteiro(p[3]);
            v.poster = img(p[4], capa); v.backdrop = img(p[4], CAPA_GRANDE); v.series = !p[1].equals("filmes");
            if (vistos.add(normalizar(v.title) + p[1])) out.add(v);
        }
        return out;
    }

    // ------------------------------------------------------------ links de vídeo
    private static Map<String, String> bases;
    private static synchronized Map<String, String> bases() {
        if (bases != null) return bases;
        Map<String, String> m = new HashMap<>();
        for (String raw : get(filmesUrl() + "indice.txt").split("\n")) {
            String l = raw.trim();
            if (l.startsWith("base:")) {
                String rest = l.substring(5).trim();
                int sp = rest.indexOf(' ');
                if (sp > 0) m.put(rest.substring(0, sp).trim(), rest.substring(sp + 1).trim());
            }
        }
        bases = m;
        return m;
    }

    static String letraArquivo(Vod v) {
        String l = v.letter == null ? "" : v.letter.trim().toUpperCase(Locale.ROOT);
        if (l.length() == 1 && l.charAt(0) >= 'A' && l.charAt(0) <= 'Z') return l;
        String t = v.title == null ? "" : v.title.trim();
        if (!t.isEmpty()) {
            String f = Normalizer.normalize(t.substring(0, 1), Normalizer.Form.NFD).replaceAll("\\p{M}", "").toUpperCase(Locale.ROOT);
            if (f.length() == 1 && f.charAt(0) >= 'A' && f.charAt(0) <= 'Z') return f;
        }
        return "%23";
    }

    static String acharLinha(String texto, String title) {
        String clean = title.trim().toLowerCase(Locale.ROOT);
        String base = clean.contains(" (") ? clean.substring(0, clean.indexOf(" (")).trim() : null;
        String viaBase = null, viaParen = null, viaParen2 = null;
        for (String line : texto.split("\n")) {
            int tab = line.indexOf('\t');
            String key = (tab >= 0 ? line.substring(0, tab) : line).trim().toLowerCase(Locale.ROOT);
            if (key.equals(clean)) return line.trim();
            if (base != null && viaBase == null && key.equals(base)) viaBase = line.trim();
            if (base != null && viaParen == null && key.startsWith(base + " (")) viaParen = line.trim();
            if (viaParen2 == null && key.startsWith(clean + " (")) viaParen2 = line.trim();
        }
        return viaBase != null ? viaBase : viaParen != null ? viaParen : viaParen2;
    }

    static String acharBloco(String texto, String title) {
        if (texto == null || texto.isEmpty()) return "";
        String clean = title.trim().toLowerCase(Locale.ROOT);
        String base = clean.contains(" (") ? clean.substring(0, clean.indexOf(" (")).trim() : null;
        String[] lines = texto.split("\n");
        int exato = -1, viaBase = -1, prefixo = -1;
        for (int i = 0; i < lines.length; i++) {
            if (!lines[i].startsWith("@")) continue;
            String k = lines[i].substring(1);
            int tb = k.indexOf('\t');
            if (tb >= 0) k = k.substring(0, tb);
            k = k.trim().toLowerCase(Locale.ROOT);
            if (k.equals(clean)) { exato = i; break; }
            if (base != null && viaBase < 0 && k.equals(base)) viaBase = i;
            if (base != null && prefixo < 0 && k.startsWith(base)) prefixo = i;
        }
        int start = exato >= 0 ? exato : viaBase >= 0 ? viaBase : prefixo;
        if (start < 0) return "";
        StringBuilder sb = new StringBuilder();
        for (int i = start + 1; i < lines.length && !lines[i].startsWith("@"); i++) sb.append(lines[i]).append('\n');
        return sb.toString();
    }

    private static String desembrulhar(String url) {
        if (!url.contains("/api/proxy?")) return url;
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("url=([^&]+)").matcher(url);
        if (!m.find()) return url;
        try {
            String o = java.net.URLDecoder.decode(m.group(1), "UTF-8");
            if (o.startsWith("http")) return o;
        } catch (Exception e) { /* mantém */ }
        return url;
    }

    private static String montarLink(String cand) {
        if (cand == null || cand.isEmpty() || cand.contains("desativado.invalid")) return "";
        if (cand.contains("api/stream")) {
            try {
                String t = baixar(cand + (cand.contains("?") ? "&json=1" : "?json=1"), 1);
                JSONObject j = new JSONObject(t);
                String u = j.optString("url");
                if (!u.isEmpty()) return desembrulhar(u);
            } catch (Exception e) { /* sem retransmissor */ }
            return "";
        }
        String low = cand.toLowerCase(Locale.ROOT);
        if (low.startsWith("http://") || low.startsWith("https://")) return desembrulhar(cand);
        int c = cand.indexOf(':');
        if (c > 1) {
            String b = bases().get(cand.substring(0, c).trim());
            String path = cand.substring(c + 1).trim();
            if (b != null && !b.contains("desativado.invalid")) return b + path + (path.contains(".") ? "" : ".mp4");
        }
        return "";
    }

    private static List<String> ordenar(List<String> pref, List<String> alt) {
        List<String> https = new ArrayList<>(), outras = new ArrayList<>(), relays = new ArrayList<>();
        List<String> todos = new ArrayList<>(pref); todos.addAll(alt);
        for (String c0 : todos) {
            String c = c0.trim();
            if (c.isEmpty() || c.contains("desativado.invalid")) continue;
            if (c.contains("api/stream")) relays.add(c);
            else if (c.toLowerCase(Locale.ROOT).startsWith("https://")) https.add(c);
            else outras.add(c);
        }
        List<String> res = new ArrayList<>();
        for (String c : https) { String r = montarLink(c); if (!r.isEmpty()) res.add(r); }
        if (res.isEmpty() && !relays.isEmpty()) { String r = montarLink(relays.get(0)); if (!r.isEmpty()) res.add(r); }
        for (String c : outras) { String r = montarLink(c); if (!r.isEmpty()) res.add(r); }
        return res;
    }

    static List<String> resolverFilme(Vod v, String prefTag) {
        String t = get(filmesUrl() + "filmes-" + letraArquivo(v) + ".txt");
        String linha = t.isEmpty() ? null : acharLinha(t, v.title);
        if (linha == null) return new ArrayList<>();
        List<String> pref = new ArrayList<>(), alt = new ArrayList<>();
        String[] partes = linha.split("\t");
        for (int i = 1; i < partes.length; i++) {
            int eq = partes[i].indexOf('=');
            if (eq > 1) {
                String tag = partes[i].substring(0, eq).trim().toLowerCase(Locale.ROOT);
                for (String u : partes[i].substring(eq + 1).split(",")) (tag.equals(prefTag) ? pref : alt).add(u);
            }
        }
        return ordenar(pref, alt);
    }

    static String blocoSerie(Vod v) {
        String L = letraArquivo(v);
        String idx = get(filmesUrl() + "series-" + L + ".txt");
        int pedaco = 0;
        String linha = idx.isEmpty() ? null : acharLinha(idx, v.title);
        if (linha != null) { String[] f = linha.split("\t"); if (f.length >= 3) pedaco = inteiro(f[2]); }
        String b = acharBloco(get(filmesUrl() + "series-" + L + "-" + pedaco + ".txt"), v.title);
        if (!b.isEmpty()) return b;
        b = acharBloco(get(filmesUrl() + "redeflix/links-animes.txt"), v.title);
        if (!b.isEmpty()) return b;
        return acharBloco(get(filmesUrl() + "redeflix/links-doramas.txt"), v.title);
    }

    static TreeMap<Integer, List<Integer>> episodios(String bloco) {
        TreeMap<Integer, TreeSet<Integer>> m = new TreeMap<>();
        for (String raw : bloco.split("\n")) {
            String[] f = raw.trim().split("\t");
            if (f.length < 4) continue;
            int s, e;
            try { s = Integer.parseInt(f[0].trim()); e = Integer.parseInt(f[1].trim()); } catch (Exception ex) { continue; }
            TreeSet<Integer> ts = m.get(s);
            if (ts == null) { ts = new TreeSet<>(); m.put(s, ts); }
            ts.add(e);
        }
        TreeMap<Integer, List<Integer>> out = new TreeMap<>();
        for (Map.Entry<Integer, TreeSet<Integer>> en : m.entrySet()) out.put(en.getKey(), new ArrayList<>(en.getValue()));
        return out;
    }

    static List<String> resolverEpisodio(String bloco, int season, int episode, String prefTag) {
        List<String> pref = new ArrayList<>(), alt = new ArrayList<>();
        for (String raw : bloco.split("\n")) {
            String[] f = raw.trim().split("\t");
            if (f.length < 4) continue;
            if (inteiro(f[0]) == season && inteiro(f[1]) == episode) {
                for (String u : f[3].trim().split(",")) (f[2].trim().toLowerCase(Locale.ROOT).equals(prefTag) ? pref : alt).add(u);
            }
        }
        return ordenar(pref, alt);
    }

    static String prefIdioma() { return sp.getString("idioma", "dub"); }
}
