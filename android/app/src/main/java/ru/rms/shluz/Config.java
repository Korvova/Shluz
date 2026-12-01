package ru.rms.shluz;

import android.content.Context;
import android.content.SharedPreferences;

/** Настройки таблички: адрес шлюза, номер таблички, ПИН настроек, киоск-режим. */
final class Config {
    private static final String PREFS = "shluz";

    String host;     // адрес шлюза: 10.0.20.113 или 10.0.20.113:8086
    String plate;    // номер таблички (из админки шлюза, вкладка «Зал»)
    String pin;      // ПИН для входа в настройки; пусто — без ПИН
    boolean kiosk;   // киоск-режим (нужен device owner)

    static Config load(Context c) {
        SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        Config cfg = new Config();
        cfg.host = p.getString("host", "");
        cfg.plate = p.getString("plate", "");
        cfg.pin = p.getString("pin", "");
        cfg.kiosk = p.getBoolean("kiosk", true);
        return cfg;
    }

    void save(Context c) {
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putString("host", host.trim())
                .putString("plate", plate.trim())
                .putString("pin", pin.trim())
                .putBoolean("kiosk", kiosk)
                .apply();
    }

    boolean isSet() {
        return !host.trim().isEmpty() && !plate.trim().isEmpty();
    }

    /** Адрес шлюза без лишнего: убираем http:// и хвостовой слэш, если их ввели. */
    static String cleanHost(String h) {
        String s = h.trim();
        if (s.startsWith("http://")) s = s.substring(7);
        if (s.startsWith("https://")) s = s.substring(8);
        while (s.endsWith("/")) s = s.substring(0, s.length() - 1);
        return s;
    }

    String plateUrl() {
        return "http://" + cleanHost(host) + "/plate/" + plate.trim();
    }

    String dataUrl() {
        return plateUrl() + "/data";
    }
}
