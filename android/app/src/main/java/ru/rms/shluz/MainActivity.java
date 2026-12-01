package ru.rms.shluz;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

/**
 * Экран таблички: на весь экран открывает http://<шлюз>/plate/<номер>.
 *
 * Страницу НЕ перезагружаем по таймеру (как делало приложение панелей бронирования):
 * она сама раз в 5 с спрашивает шлюз и при обрыве связи оставляет ФИО на экране (465).
 * Если шлюз недоступен уже при запуске (планшет включился раньше сервера) —
 * показываем «Нет связи с шлюзом» и повторяем загрузку каждые 5 с.
 *
 * Настройки: 5 быстрых касаний в левом верхнем углу (если задан ПИН — спросим его).
 */
public class MainActivity extends Activity {

    private static final long RETRY_MS = 5000;
    // если шлюз молчит (пакеты теряются), браузер ждёт ответа минутами — обрываем сами
    private static final long LOAD_TIMEOUT_MS = 15000;

    private FrameLayout root;
    private WebView web;
    private TextView status;
    private final Handler handler = new Handler(Looper.getMainLooper());

    private String currentUrl = "";
    private boolean mainFrameFailed;
    private int taps;
    private long firstTapAt;

    private final Runnable retry = new Runnable() {
        @Override public void run() {
            if (web != null && !currentUrl.isEmpty()) load(currentUrl);
        }
    };

    private final Runnable loadTimeout = new Runnable() {
        @Override public void run() {
            if (web != null) web.stopLoading();
            failed("шлюз не отвечает");
        }
    };

    private void load(String url) {
        mainFrameFailed = false;
        handler.removeCallbacks(loadTimeout);
        handler.postDelayed(loadTimeout, LOAD_TIMEOUT_MS);
        web.loadUrl(url);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_FULLSCREEN);

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(0x1a, 0x1a, 0x2e));

        createWebView();

        status = new TextView(this);
        status.setTextColor(Color.WHITE);
        status.setTextSize(30);
        status.setGravity(Gravity.CENTER);
        status.setBackgroundColor(Color.rgb(0x1a, 0x1a, 0x2e));
        status.setPadding(40, 40, 40, 40);
        status.setVisibility(View.GONE);
        root.addView(status, new FrameLayout.LayoutParams(-1, -1));

        // невидимая зона в левом верхнем углу: 5 касаний за 3 с — настройки
        View corner = new View(this);
        int size = (int) (110 * getResources().getDisplayMetrics().density);
        corner.setOnTouchListener(new View.OnTouchListener() {
            @Override public boolean onTouch(View v, MotionEvent e) {
                if (e.getAction() == MotionEvent.ACTION_DOWN) cornerTap();
                return true;
            }
        });
        root.addView(corner, new FrameLayout.LayoutParams(size, size, Gravity.TOP | Gravity.START));

        setContentView(root);
        hideSystemUi();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void createWebView() {
        if (web != null) {
            root.removeView(web);
            web.destroy();
        }
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(0x1a, 0x1a, 0x2e));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.setWebViewClient(new Client());
        root.addView(web, 0, new FrameLayout.LayoutParams(-1, -1));
    }

    @Override
    protected void onResume() {
        super.onResume();
        hideSystemUi();
        Config cfg = Config.load(this);
        if (!cfg.isSet()) {
            // первый запуск: сразу в настройки
            startActivity(new Intent(this, SettingsActivity.class));
            return;
        }
        String url = cfg.plateUrl();
        if (!url.equals(currentUrl)) {
            currentUrl = url;
            handler.removeCallbacks(retry);
            showStatus("Подключаюсь к шлюзу…\n" + url);
            load(url);
        }
        if (cfg.kiosk) startKiosk();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    @Override
    public void onBackPressed() {
        // табличка: «Назад» ничего не делает
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (web != null) web.destroy();
        super.onDestroy();
    }

    // ---------- загрузка страницы ----------

    private class Client extends WebViewClient {
        @Override
        public void onPageFinished(WebView view, String url) {
            handler.removeCallbacks(loadTimeout);
            if (!mainFrameFailed) hideStatus();
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (Build.VERSION.SDK_INT >= 23 && request.isForMainFrame()) {
                failed(String.valueOf(error.getDescription()));
            }
        }

        @SuppressWarnings("deprecation")
        @Override
        public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
            if (Build.VERSION.SDK_INT < 23 && failingUrl != null && failingUrl.equals(currentUrl)) {
                failed(description);
            }
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
            if (request.isForMainFrame() && response.getStatusCode() >= 500) {
                failed("шлюз ответил " + response.getStatusCode());
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return false; // всё открываем здесь же
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            // движок страницы упал — пересоздаём и грузим заново
            createWebView();
            handler.post(retry);
            return true;
        }
    }

    private void failed(String why) {
        mainFrameFailed = true;
        handler.removeCallbacks(loadTimeout);
        showStatus("Нет связи с шлюзом\n" + Config.cleanHost(Config.load(this).host)
                + "\n\nПовторяю каждые 5 секунд…\n(" + why + ")");
        handler.removeCallbacks(retry);
        handler.postDelayed(retry, RETRY_MS);
    }

    private void showStatus(String text) {
        status.setText(text);
        status.setVisibility(View.VISIBLE);
    }

    private void hideStatus() {
        status.setVisibility(View.GONE);
    }

    // ---------- вход в настройки ----------

    private void cornerTap() {
        long now = System.currentTimeMillis();
        if (now - firstTapAt > 3000) {
            firstTapAt = now;
            taps = 0;
        }
        taps++;
        if (taps >= 5) {
            taps = 0;
            openSettings();
        }
    }

    private void openSettings() {
        final Config cfg = Config.load(this);
        if (cfg.pin.isEmpty()) {
            goSettings();
            return;
        }
        final EditText input = new EditText(this);
        input.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD);
        new AlertDialog.Builder(this)
                .setTitle("ПИН настроек")
                .setView(input)
                .setPositiveButton("OK", (d, w) -> {
                    if (input.getText().toString().equals(cfg.pin)) goSettings();
                    else Toast.makeText(this, "Неверный ПИН", Toast.LENGTH_SHORT).show();
                })
                .setNegativeButton("Отмена", null)
                .show();
    }

    private void goSettings() {
        stopKiosk();
        startActivity(new Intent(this, SettingsActivity.class));
    }

    // ---------- полный экран и киоск ----------

    @SuppressWarnings("deprecation")
    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }

    private void startKiosk() {
        DevicePolicyManager dpm = (DevicePolicyManager) getSystemService(Context.DEVICE_POLICY_SERVICE);
        if (dpm == null || !dpm.isDeviceOwnerApp(getPackageName())) return; // без device owner не пиним экран
        dpm.setLockTaskPackages(new ComponentName(this, AdminReceiver.class), new String[]{getPackageName()});
        try {
            startLockTask();
        } catch (Exception ignored) {
        }
    }

    private void stopKiosk() {
        try {
            stopLockTask();
        } catch (Exception ignored) {
        }
    }
}
