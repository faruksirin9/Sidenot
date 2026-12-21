package com.nomadrealms.nomadapp;

// Telefonda "Google ile bağlan": Android'in kendi Google izin penceresi (Google Play hizmetleri, AuthorizationClient).
// Yalnızca erişim anahtarı döner; Drive işleri uygulamanın JavaScript tarafında (drive.js) yapılır.
// Uygulama kimliği Google'da paket adı + imza parmak iziyle eşleşir; uygulamaya gizli anahtar girmez.

import android.app.Activity;
import android.app.PendingIntent;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.Scope;
import java.util.Arrays;
import java.util.List;

@CapacitorPlugin(name = "NomadGoogle")
public class NomadGooglePlugin extends Plugin {
    private static final List<Scope> SCOPES = Arrays.asList(
        new Scope("https://www.googleapis.com/auth/userinfo.email"),
        new Scope("https://www.googleapis.com/auth/drive.file"),
        new Scope("https://www.googleapis.com/auth/drive.appdata")
    );
    private ActivityResultLauncher<IntentSenderRequest> consent;
    private PluginCall pending;

    @Override
    public void load() {
        consent = getActivity().registerForActivityResult(
            new ActivityResultContracts.StartIntentSenderForResult(), this::onConsent);
    }

    @PluginMethod
    public void authorize(final PluginCall call) {
        final boolean interactive = !Boolean.FALSE.equals(call.getBoolean("interactive", true));
        AuthorizationRequest req = AuthorizationRequest.builder().setRequestedScopes(SCOPES).build();
        Identity.getAuthorizationClient(getActivity()).authorize(req)
            .addOnSuccessListener(res -> {
                if (res.hasResolution()) {
                    PendingIntent pi = res.getPendingIntent();
                    if (!interactive || pi == null) { call.reject("Google izni gerekiyor", "NEEDS_CONSENT"); return; }
                    if (pending != null) pending.reject("Yeni istek geldi", "CANCELED");
                    pending = call;
                    try {
                        consent.launch(new IntentSenderRequest.Builder(pi.getIntentSender()).build());
                    } catch (Exception e) {
                        pending = null;
                        call.reject("Google izin penceresi açılamadı", "FAILED", e);
                    }
                } else {
                    resolveToken(call, res);
                }
            })
            .addOnFailureListener(e -> call.reject(e.getMessage() != null ? e.getMessage() : "Google hatası", "FAILED", e));
    }

    private void onConsent(ActivityResult r) {
        PluginCall call = pending;
        pending = null;
        if (call == null) return;
        if (r.getResultCode() != Activity.RESULT_OK || r.getData() == null) {
            call.reject("Vazgeçildi", "CANCELED");
            return;
        }
        try {
            AuthorizationResult res = Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(r.getData());
            resolveToken(call, res);
        } catch (ApiException e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "Google hatası", "FAILED", e);
        }
    }

    private void resolveToken(PluginCall call, AuthorizationResult res) {
        String token = res.getAccessToken();
        if (token == null) { call.reject("Google erişim anahtarı gelmedi", "FAILED"); return; }
        JSObject o = new JSObject();
        o.put("accessToken", token);
        call.resolve(o);
    }
}
