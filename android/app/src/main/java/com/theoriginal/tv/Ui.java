package com.theoriginal.tv;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.Looper;
import android.util.LruCache;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.widget.ImageView;
import android.widget.TextView;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

final class Ui {
    static final int BG = Color.parseColor("#0B0B10"), SURF = Color.parseColor("#17171F"), ACCENT = Color.parseColor("#E5384B"),
        TEXT = Color.parseColor("#F2F2F5"), MUTED = Color.parseColor("#8D8D99"), FOCO = Color.parseColor("#2A2A36");

    static final Handler main = new Handler(Looper.getMainLooper());
    private static final ExecutorService pool = Executors.newFixedThreadPool(4);
    private static final ExecutorService imgs = Executors.newFixedThreadPool(4);

    interface Done<T> { void run(T r); }
    interface Work<T> { T run(); }

    static <T> void async(final Work<T> w, final Done<T> d) {
        pool.execute(() -> {
            T r = null;
            try { r = w.run(); } catch (Throwable t) { /* r nulo */ }
            final T fr = r;
            main.post(() -> d.run(fr));
        });
    }

    static int dp(Context c, float v) { return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, c.getResources().getDisplayMetrics())); }

    static TextView text(Context c, String t, float sp, int cor, boolean bold) {
        TextView v = new TextView(c);
        v.setText(t); v.setTextSize(sp); v.setTextColor(cor);
        if (bold) v.setTypeface(Typeface.DEFAULT_BOLD);
        return v;
    }

    static GradientDrawable caixa(int cor, float raio, Context c) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(cor); g.setCornerRadius(dp(c, raio));
        return g;
    }

    /** Botão/ chip com destaque de foco (controle remoto). */
    static TextView chip(Context c, String t, boolean ativo) {
        TextView v = text(c, t, 14, ativo ? Color.WHITE : TEXT, true);
        v.setGravity(Gravity.CENTER);
        v.setPadding(dp(c, 14), dp(c, 8), dp(c, 14), dp(c, 8));
        v.setFocusable(true); v.setClickable(true);
        estilo(v, ativo ? ACCENT : SURF, c);
        return v;
    }
    static void estilo(final TextView v, final int cor, final Context c) {
        v.setBackground(caixa(cor, 18, c));
        v.setOnFocusChangeListener((x, f) -> v.setBackground(caixa(f ? Color.parseColor("#FF6B7C") : cor, 18, c)));
    }

    // ---- imagens
    private static final LruCache<String, Bitmap> cache = new LruCache<String, Bitmap>(24 * 1024 * 1024) {
        @Override protected int sizeOf(String k, Bitmap b) { return b.getByteCount(); }
    };

    static void imagem(final ImageView iv, final String url, final int maxLargura) {
        iv.setTag(url);
        iv.setImageDrawable(null);
        if (url == null || url.isEmpty()) return;
        Bitmap b = cache.get(url);
        if (b != null) { iv.setImageBitmap(b); return; }
        imgs.execute(() -> {
            Bitmap bm = null;
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(10000); c.setReadTimeout(15000);
                InputStream in = c.getInputStream();
                byte[] data = new byte[0];
                java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream();
                byte[] buf = new byte[8192]; int n;
                while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
                in.close();
                data = o.toByteArray();
                BitmapFactory.Options op = new BitmapFactory.Options();
                op.inJustDecodeBounds = true;
                BitmapFactory.decodeByteArray(data, 0, data.length, op);
                int s = 1;
                while (op.outWidth / (s * 2) >= maxLargura) s *= 2;
                op = new BitmapFactory.Options(); op.inSampleSize = s;
                bm = BitmapFactory.decodeByteArray(data, 0, data.length, op);
            } catch (Exception e) { /* sem imagem */ }
            final Bitmap fb = bm;
            if (fb != null) cache.put(url, fb);
            main.post(() -> { if (fb != null && url.equals(iv.getTag())) iv.setImageBitmap(fb); });
        });
    }

    static void toast(Context c, String t) { android.widget.Toast.makeText(c, t, android.widget.Toast.LENGTH_LONG).show(); }
    static View espaco(Context c, int h) { View v = new View(c); v.setLayoutParams(new android.widget.LinearLayout.LayoutParams(1, dp(c, h))); return v; }
}
