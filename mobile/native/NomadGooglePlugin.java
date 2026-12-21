package com.nomadrealms.nomadapp;

// Telefonda "Google ile bağlan": Android'in kendi Google izin penceresi (Google Play hizmetleri, AuthorizationClient).
// Yalnızca erişim anahtarı döner; Drive işleri uygulamanın JavaScript tarafında (drive.js) yapılır.
// Uygulama kimliği Google'da paket adı + imza parmak iziyle eşleşir; uygulamaya gizli anahtar girmez.

import android.accounts.Account;
import android.accounts.AccountManager;
import android.app.Activity;
import android.app.PendingIntent;
import android.content.Intent;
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
import com.google.android.gms.auth.api.identity.ClearTokenRequest;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.auth.api.identity.RevokeAccessRequest;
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
    private ActivityResultLauncher<Intent> picker;
    private PluginCall pending, pendingPick;

    @Override
    public void load() {
        consent = getActivity().registerForActivityResult(
            new ActivityResultContracts.StartIntentSenderForResult(), this::onConsent);
        picker = getActivity().registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(), this::onPicked);
    }

    // Android'in hesap seçme penceresi: her girişte hangi Google hesabıyla girileceği seçilir (yeni hesap da eklenebilir)
    @PluginMethod
    @SuppressWarnings("deprecation")
    public void chooseAccount(final PluginCall call) {
        if (pendingPick != null) pendingPick.reject("Yeni istek geldi", "CANCELED");
        pendingPick = call;
        try {
            Intent i = AccountManager.newChooseAccountIntent(null, null, new String[] { "com.google" }, true, null, null, null, null);
            picker.launch(i);
        } catch (Exception e) {
            pendingPick = null;
            call.reject("Hesap seçme penceresi açılamadı", "FAILED", e);
        }
    }

    private void onPicked(ActivityResult r) {
        PluginCall call = pendingPick;
        pendingPick = null;
        if (call == null) return;
        String name = r.getData() != null ? r.getData().getStringExtra(AccountManager.KEY_ACCOUNT_NAME) : null;
        if (r.getResultCode() != Activity.RESULT_OK || name == null) { call.reject("Vazgeçildi", "CANCELED"); return; }
        JSObject o = new JSObject();
        o.put("email", name);
        call.resolve(o);
    }

    // Google hizmetlerinin önbelleğindeki eski anahtarı sil (süresi dolmuş ya da geri alınmış anahtar geri verilmesin)
    @PluginMethod
    public void clearToken(final PluginCall call) {
        final String token = call.getString("token");
        if (token == null || token.isEmpty()) { call.resolve(); return; }
        Identity.getAuthorizationClient(getActivity())
            .clearToken(ClearTokenRequest.builder().setToken(token).build())
            .addOnCompleteListener(t -> call.resolve());
    }

    // Hesabın verdiği izni tamamen geri al: Google hizmetleri hem izni hem önbellekteki anahtarları unutur
    @PluginMethod
    public void revoke(final PluginCall call) {
        final String account = call.getString("account");
        if (account == null || account.isEmpty()) { call.reject("Hesap belirtilmedi", "FAILED"); return; }
        RevokeAccessRequest req = RevokeAccessRequest.builder()
            .setAccount(new Account(account, "com.google"))
            .setScopes(SCOPES)
            .build();
        Identity.getAuthorizationClient(getActivity()).revokeAccess(req)
            .addOnSuccessListener(v -> call.resolve())
            .addOnFailureListener(e -> call.reject(e.getMessage() != null ? e.getMessage() : "Google hatası", "FAILED", e));
    }

    @PluginMethod
    public void authorize(final PluginCall call) {
        final boolean interactive = !Boolean.FALSE.equals(call.getBoolean("interactive", true));
        final String account = call.getString("account");
        AuthorizationRequest.Builder b = AuthorizationRequest.builder().setRequestedScopes(SCOPES);
        if (account != null && !account.isEmpty()) b.setAccount(new Account(account, "com.google"));
        AuthorizationRequest req = b.build();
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
        List<String> granted = res.getGrantedScopes();   // kullanıcı bazı izin kutularını boş bırakabilir
        if (granted != null) o.put("scopes", android.text.TextUtils.join(" ", granted));
        call.resolve(o);
    }
}
