package com.theoriginal.tv;

import android.content.Context;
import android.view.View;
import android.view.ViewGroup;

import androidx.recyclerview.widget.RecyclerView;

import java.util.ArrayList;
import java.util.List;

/** Adaptador genérico: cria a linha por código e preenche com bind(). */
class Lista<T> extends RecyclerView.Adapter<Lista.VH> {
    interface Fabrica { View criar(Context c); }
    interface Preencher<T> { void bind(View v, T item, int pos); }

    final List<T> itens = new ArrayList<>();
    private final Fabrica fabrica;
    private final Preencher<T> preencher;

    Lista(Fabrica f, Preencher<T> p) { fabrica = f; preencher = p; }

    void set(List<T> novos) { itens.clear(); itens.addAll(novos); notifyDataSetChanged(); }

    static class VH extends RecyclerView.ViewHolder { VH(View v) { super(v); } }

    @Override public VH onCreateViewHolder(ViewGroup p, int t) { return new VH(fabrica.criar(p.getContext())); }
    @Override public void onBindViewHolder(VH h, int i) { preencher.bind(h.itemView, itens.get(i), i); }
    @Override public int getItemCount() { return itens.size(); }
}
