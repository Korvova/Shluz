package ru.rms.shluz;

import android.app.Activity;
import android.app.admin.DevicePolicyManager;
import android.content.Context;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.NetworkInterface;
import java.net.URL;
import java.util.Collections;

/**
 * Настройки таблички: адрес шлюза, номер таблички (из админки шлюза), ПИН, киоск.
 * «Проверить» спрашивает шлюз и показывает, кто сейчас сидит на этом месте.
 */
public class SettingsActivity extends Activity {

    private EditText host, plate, pin;
    private CheckBox kiosk;
    private TextView result;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Config cfg = Config.load(this);
        int pad = dp(20);

        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(pad, pad, pad, pad);

        TextView title = text("Табличка RMS — настройки", 24);
        box.addView(title);
        box.addView(text("Версия " + version() + " · IP планшета: " + deviceIp(), 14));

        box.addView(label("Адрес шлюза"));
        host = edit(cfg.host, "например 10.0.20.113", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        box.addView(host);

        box.addView(label("Номер таблички (в админке шлюза: вкладка «Зал», адрес …/plate/<номер>)"));
        plate = edit(cfg.plate, "например 1", InputType.TYPE_CLASS_NUMBER);
        box.addView(plate);

        box.addView(label("ПИН для входа в настройки (пусто — без ПИН)"));
        pin = edit(cfg.pin, "", InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD);
        box.addView(pin);

        kiosk = new CheckBox(this);
        kiosk.setText("Киоск-режим: из таблички нельзя выйти" + (isDeviceOwner() ? "" : " (нужен device owner — см. инструкцию)"));
        kiosk.setChecked(cfg.kiosk);
        kiosk.setPadding(0, dp(12), 0, dp(4));
        box.addView(kiosk);

        LinearLayout buttons = new LinearLayout(this);
        buttons.setOrientation(LinearLayout.HORIZONTAL);
        buttons.setPadding(0, dp(16), 0, 0);
        Button check = new Button(this);
        check.setText("Проверить");
        check.setOnClickListener(v -> check());
        Button save = new Button(this);
        save.setText("Сохранить и открыть");
        save.setOnClickListener(v -> save());
        buttons.addView(check);
        buttons.addView(save);
        box.addView(buttons);

        result = text("", 16);
        result.setPadding(0, dp(16), 0, 0);
        box.addView(result);

        if (isDeviceOwner()) {
            // киоск включается через adb (device owner); снять его можно отсюда, без сброса планшета
            Button release = new Button(this);
            release.setText("Снять киоск полностью (device owner)");
            release.setOnClickListener(v -> releaseDeviceOwner());
            LinearLayout.LayoutParams rp = new LinearLayout.LayoutParams(-2, -2);
            rp.topMargin = dp(28);
            box.addView(release, rp);
        }

        Button exit = new Button(this);
        exit.setText("Выйти из приложения");
        exit.setOnClickListener(v -> {
            try { stopLockTask(); } catch (Exception ignored) { }
            finishAffinity();
        });
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-2, -2);
        lp.topMargin = dp(28);
        box.addView(exit, lp);

        ScrollView scroll = new ScrollView(this);
        scroll.addView(box);
        setContentView(scroll);
    }

    private void save() {
        Config cfg = readForm();
        if (!cfg.isSet()) {
            result.setText("Укажите адрес шлюза и номер таблички");
            return;
        }
        cfg.save(this);
        Toast.makeText(this, "Сохранено", Toast.LENGTH_SHORT).show();
        finish(); // вернёмся на экран таблички, он откроет новый адрес
    }

    private void check() {
        final Config cfg = readForm();
        if (!cfg.isSet()) {
            result.setText("Укажите адрес шлюза и номер таблички");
            return;
        }
        result.setText("Проверяю " + cfg.dataUrl() + " …");
        new Thread(() -> {
            String msg;
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(cfg.dataUrl()).openConnection();
                c.setConnectTimeout(4000);
                c.setReadTimeout(4000);
                int code = c.getResponseCode();
                InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream();
                JSONObject j = new JSONObject(read(in));
                if (code == 404) {
                    msg = "Шлюз отвечает, но таблички №" + cfg.plate.trim() + " нет. Проверьте номер на вкладке «Зал».";
                } else if (code == 200) {
                    String fio = j.optString("fio");
                    msg = "Связь есть. Табличка «" + j.optString("name") + "»: "
                            + (fio.isEmpty() ? "место свободно" : fio + ", " + j.optString("position"));
                } else {
                    msg = "Шлюз ответил кодом " + code;
                }
            } catch (Exception e) {
                msg = "Нет связи с шлюзом: " + e.getMessage();
            }
            final String text = msg;
            runOnUiThread(() -> result.setText(text));
        }).start();
    }

    private Config readForm() {
        Config cfg = new Config();
        cfg.host = Config.cleanHost(host.getText().toString());
        cfg.plate = plate.getText().toString().trim();
        cfg.pin = pin.getText().toString().trim();
        cfg.kiosk = kiosk.isChecked();
        return cfg;
    }

    // ---------- помощники ----------

    private static String read(InputStream in) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[4096];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        return out.toString("UTF-8");
    }

    @SuppressWarnings("deprecation")
    private void releaseDeviceOwner() {
        DevicePolicyManager dpm = (DevicePolicyManager) getSystemService(Context.DEVICE_POLICY_SERVICE);
        try {
            stopLockTask();
        } catch (Exception ignored) {
        }
        try {
            dpm.clearDeviceOwnerApp(getPackageName());
            Config cfg = readForm();
            cfg.kiosk = false;
            cfg.save(this);
            Toast.makeText(this, "Киоск снят: приложение больше не device owner", Toast.LENGTH_LONG).show();
            recreate();
        } catch (Exception e) {
            result.setText("Не удалось снять device owner: " + e.getMessage());
        }
    }

    private boolean isDeviceOwner() {
        DevicePolicyManager dpm = (DevicePolicyManager) getSystemService(Context.DEVICE_POLICY_SERVICE);
        return dpm != null && dpm.isDeviceOwnerApp(getPackageName());
    }

    private String version() {
        try {
            PackageInfo p = getPackageManager().getPackageInfo(getPackageName(), 0);
            return p.versionName;
        } catch (Exception e) {
            return "?";
        }
    }

    private static String deviceIp() {
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                for (java.net.InetAddress a : Collections.list(ni.getInetAddresses())) {
                    if (!a.isLoopbackAddress() && a instanceof java.net.Inet4Address) return a.getHostAddress();
                }
            }
        } catch (Exception ignored) {
        }
        return "нет сети";
    }

    private int dp(int v) {
        return (int) (v * getResources().getDisplayMetrics().density);
    }

    private TextView text(String s, int sp) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(Color.WHITE);
        return t;
    }

    private TextView label(String s) {
        TextView t = text(s, 15);
        t.setPadding(0, dp(16), 0, dp(4));
        t.setTextColor(Color.rgb(0xb0, 0xbe, 0xd8));
        return t;
    }

    private EditText edit(String value, String hint, int type) {
        EditText e = new EditText(this);
        e.setText(value);
        e.setHint(hint);
        e.setInputType(type);
        e.setSingleLine(true);
        e.setGravity(Gravity.START);
        return e;
    }
}
