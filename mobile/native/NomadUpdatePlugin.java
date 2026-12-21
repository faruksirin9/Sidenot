package com.nomadrealms.nomadapp;

// Tek dokunuşla güncelleme: yeni APK uygulamanın içinde indirilir ve Android'in kurulum penceresi doğrudan açılır.
// (Play Store dışındaki uygulamalarda Android her kurulumda kullanıcıdan onay ister; bu atlanamaz.)

import android.content.Intent;
import android.net.Uri;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

@CapacitorPlugin(name = "NomadUpdate")
public class NomadUpdatePlugin extends Plugin {

    @PluginMethod
    public void install(final PluginCall call) {
        final String url = call.getString("url");
        if (url == null || !url.startsWith("https://")) { call.reject("Geçersiz adres", "FAILED"); return; }
        new Thread(() -> {
            try {
                final File out = new File(getContext().getCacheDir(), "NomadApp-guncelleme.apk");
                download(url, out);
                getActivity().runOnUiThread(() -> {
                    try {
                        openInstaller(out);
                        call.resolve();
                    } catch (Exception e) {
                        call.reject("Kurulum penceresi açılamadı", "FAILED", e);
                    }
                });
            } catch (Exception e) {
                call.reject("İndirilemedi: " + e.getMessage(), "FAILED", e);
            }
        }).start();
    }

    private void download(String url, File out) throws IOException {
        for (int hop = 0; hop < 8; hop++) {
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(20000);
            c.setReadTimeout(60000);
            int code = c.getResponseCode();
            if (code >= 300 && code < 400) {
                String next = c.getHeaderField("Location");
                c.disconnect();
                if (next == null) throw new IOException("yönlendirme adresi yok");
                url = new URL(new URL(url), next).toString();
                continue;
            }
            if (code != 200) { c.disconnect(); throw new IOException("HTTP " + code); }
            long total = c.getContentLengthLong(), done = 0;
            int lastPct = -1;
            try (InputStream in = c.getInputStream(); FileOutputStream fo = new FileOutputStream(out)) {
                byte[] buf = new byte[65536];
                int n;
                while ((n = in.read(buf)) > 0) {
                    fo.write(buf, 0, n);
                    done += n;
                    if (total > 0) {
                        int pct = (int) (done * 100 / total);
                        if (pct != lastPct) {
                            lastPct = pct;
                            JSObject p = new JSObject();
                            p.put("pct", pct);
                            notifyListeners("progress", p);
                        }
                    }
                }
            } finally {
                c.disconnect();
            }
            return;
        }
        throw new IOException("çok fazla yönlendirme");
    }

    private void openInstaller(File f) {
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
        Intent i = new Intent(Intent.ACTION_VIEW);
        i.setDataAndType(uri, "application/vnd.android.package-archive");
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
    }
}
