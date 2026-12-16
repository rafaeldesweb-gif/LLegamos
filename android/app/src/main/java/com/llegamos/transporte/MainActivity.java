package com.llegamos.transporte;

import android.Manifest;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import java.util.ArrayList;
import java.util.List;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private static final int STARTUP_PERMISSIONS_REQUEST = 7401;
    private static final String PERMISSIONS_VERSION = "startup_permissions_v1";
    private boolean backgroundPermissionRequested;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        requestStartupPermissionsOnce();
    }

    private void requestStartupPermissionsOnce() {
        SharedPreferences preferences = getSharedPreferences("llegamos_permissions", MODE_PRIVATE);
        if (preferences.getBoolean(PERMISSIONS_VERSION, false)) return;
        preferences.edit().putBoolean(PERMISSIONS_VERSION, true).apply();

        List<String> permissions = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            if (checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
                permissions.add(Manifest.permission.ACCESS_COARSE_LOCATION);
            }
            if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
                permissions.add(Manifest.permission.ACCESS_FINE_LOCATION);
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            permissions.add(Manifest.permission.POST_NOTIFICATIONS);
        }

        if (!permissions.isEmpty()) {
            requestPermissions(permissions.toArray(new String[0]), STARTUP_PERMISSIONS_REQUEST);
        } else if (!requestBackgroundLocationPermission()) {
            scheduleHomeShortcutRequest();
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == STARTUP_PERMISSIONS_REQUEST) {
            if (!requestBackgroundLocationPermission()) scheduleHomeShortcutRequest();
        } else if (requestCode == 7402) {
            scheduleHomeShortcutRequest();
        }
    }

    private boolean requestBackgroundLocationPermission() {
        if (backgroundPermissionRequested || Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false;
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED
                && checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) return false;
        if (checkSelfPermission(Manifest.permission.ACCESS_BACKGROUND_LOCATION) == PackageManager.PERMISSION_GRANTED) return false;
        backgroundPermissionRequested = true;
        new Handler(Looper.getMainLooper()).postDelayed(
                () -> requestPermissions(new String[]{Manifest.permission.ACCESS_BACKGROUND_LOCATION}, 7402),
                350
        );
        return true;
    }

    private void scheduleHomeShortcutRequest() {
        new Handler(Looper.getMainLooper()).postDelayed(this::requestHomeShortcut, 500);
    }

    private void requestHomeShortcut() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        ShortcutManager shortcutManager = getSystemService(ShortcutManager.class);
        if (shortcutManager == null || !shortcutManager.isRequestPinShortcutSupported()) return;
        for (ShortcutInfo shortcut : shortcutManager.getPinnedShortcuts()) {
            if ("llegamos-home".equals(shortcut.getId())) return;
        }

        Intent launchIntent = new Intent(this, MainActivity.class)
                .setAction(Intent.ACTION_MAIN)
                .addCategory(Intent.CATEGORY_LAUNCHER);
        ShortcutInfo shortcut = new ShortcutInfo.Builder(this, "llegamos-home")
                .setShortLabel("LLEGAMOS")
                .setLongLabel("Abrir LLEGAMOS")
                .setIcon(Icon.createWithResource(this, R.mipmap.ic_launcher))
                .setIntent(launchIntent)
                .build();
        shortcutManager.requestPinShortcut(shortcut, null);
    }
}
