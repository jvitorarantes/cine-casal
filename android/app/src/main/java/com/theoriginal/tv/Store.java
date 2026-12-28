package com.theoriginal.tv;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** Favoritos, "continuar assistindo" e progresso por episódio (tudo no aparelho). */
final class Store {
    static class Recent { Data.Vod v; int s, e; long pos, dur; }

    private static String chave(Data.Vod v) { return v.cat + "|" + v.title.toLowerCase(); }

    // ---- canais favoritos
    static boolean favCanal(String nome) { return Data.sp.getStringSet("favCanais", new HashSet<>()).contains(nome); }
    static void alternarCanal(String nome) {
        Set<String> s = new HashSet<>(Data.sp.getStringSet("favCanais", new HashSet<>()));
        if (!s.remove(nome)) s.add(nome);
        Data.sp.edit().putStringSet("favCanais", s).apply();
    }

    // ---- filmes/séries favoritos
    static List<Data.Vod> favVods() {
        List<Data.Vod> out = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(Data.sp.getString("favVod", "[]"));
            for (int i = 0; i < a.length(); i++) out.add(Data.Vod.from(a.getJSONObject(i)));
        } catch (Exception e) { /* vazio */ }
        return out;
    }
    static boolean favVod(Data.Vod v) {
        for (Data.Vod f : favVods()) if (chave(f).equals(chave(v))) return true;
        return false;
    }
    static void alternarVod(Data.Vod v) {
        try {
            JSONArray a = new JSONArray(Data.sp.getString("favVod", "[]"));
            JSONArray n = new JSONArray();
            boolean tinha = false;
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                if (chave(Data.Vod.from(o)).equals(chave(v))) tinha = true; else n.put(o);
            }
            if (!tinha) n.put(v.json());
            Data.sp.edit().putString("favVod", n.toString()).apply();
        } catch (Exception e) { /* ignora */ }
    }

    // ---- progresso
    static void salvar(Data.Vod v, int s, int e, long pos, long dur) {
        try {
            JSONObject p = new JSONObject(Data.sp.getString("prog", "{}"));
            JSONObject x = new JSONObject();
            x.put("pos", pos); x.put("dur", dur);
            p.put(chave(v) + "|" + s + "|" + e, x);
            JSONArray rec = new JSONArray(Data.sp.getString("recentes", "[]"));
            JSONArray n = new JSONArray();
            JSONObject r = new JSONObject();
            r.put("v", v.json()); r.put("s", s); r.put("e", e); r.put("pos", pos); r.put("dur", dur);
            n.put(r);
            for (int i = 0; i < rec.length() && n.length() < 30; i++) {
                JSONObject o = rec.getJSONObject(i);
                if (!chave(Data.Vod.from(o.getJSONObject("v"))).equals(chave(v))) n.put(o);
            }
            Data.sp.edit().putString("prog", p.toString()).putString("recentes", n.toString()).apply();
        } catch (Exception ex) { /* ignora */ }
    }
    static long[] progresso(Data.Vod v, int s, int e) {
        try {
            JSONObject x = new JSONObject(Data.sp.getString("prog", "{}")).optJSONObject(chave(v) + "|" + s + "|" + e);
            if (x != null) return new long[]{x.optLong("pos"), x.optLong("dur")};
        } catch (Exception ex) { /* sem progresso */ }
        return new long[]{0, 0};
    }
    static List<Recent> recentes() {
        List<Recent> out = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(Data.sp.getString("recentes", "[]"));
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                Recent r = new Recent();
                r.v = Data.Vod.from(o.getJSONObject("v")); r.s = o.optInt("s"); r.e = o.optInt("e");
                r.pos = o.optLong("pos"); r.dur = o.optLong("dur");
                out.add(r);
            }
        } catch (Exception ex) { /* vazio */ }
        return out;
    }
    static Recent ultimo(Data.Vod v) {
        for (Recent r : recentes()) if (chave(r.v).equals(chave(v))) return r;
        return null;
    }
}
