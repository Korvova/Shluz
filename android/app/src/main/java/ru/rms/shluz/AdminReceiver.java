package ru.rms.shluz;

import android.app.admin.DeviceAdminReceiver;

/** Нужен для киоск-режима: adb shell dpm set-device-owner ru.rms.shluz/.AdminReceiver */
public class AdminReceiver extends DeviceAdminReceiver {
}
