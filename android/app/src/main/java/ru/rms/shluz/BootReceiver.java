package ru.rms.shluz;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Запасной автозапуск после включения. Основной путь — приложение назначено домашним экраном. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) {
            Intent start = new Intent(context, MainActivity.class);
            start.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                context.startActivity(start);
            } catch (Exception ignored) {
                // Android 10+ может запретить запуск из фона — тогда сработает домашний экран
            }
        }
    }
}
