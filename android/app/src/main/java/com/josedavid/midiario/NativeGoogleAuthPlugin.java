package com.josedavid.midiario;

import android.app.Activity;
import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException;

@CapacitorPlugin(name = "NativeGoogleAuth")
public class NativeGoogleAuthPlugin extends Plugin {

    @PluginMethod
    public void signIn(PluginCall call) {
        String webClientId = call.getString("webClientId");
        if (webClientId == null || webClientId.trim().isEmpty()) {
            call.reject("Falta configurar VITE_GOOGLE_WEB_CLIENT_ID.", "AUTH_NOT_CONFIGURED");
            return;
        }

        Activity activity = getActivity();
        if (activity == null) {
            call.reject("No hay actividad de Android disponible.", "AUTH_NO_ACTIVITY");
            return;
        }

        activity.runOnUiThread(() -> {
            CredentialManager credentialManager = CredentialManager.create(activity);
            GetSignInWithGoogleOption googleOption = new GetSignInWithGoogleOption.Builder(webClientId.trim())
                .build();
            GetCredentialRequest request = new GetCredentialRequest.Builder()
                .addCredentialOption(googleOption)
                .build();

            credentialManager.getCredentialAsync(
                activity,
                request,
                null,
                ContextCompat.getMainExecutor(activity),
                new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                    @Override
                    public void onResult(GetCredentialResponse result) {
                        Credential credential = result.getCredential();
                        if (
                            credential instanceof CustomCredential
                            && GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())
                        ) {
                            try {
                                GoogleIdTokenCredential tokenCred = GoogleIdTokenCredential.createFrom(
                                    credential.getData()
                                );
                                JSObject ret = new JSObject();
                                ret.put("idToken", tokenCred.getIdToken());
                                ret.put("email", tokenCred.getId());
                                if (tokenCred.getDisplayName() != null) {
                                    ret.put("displayName", tokenCred.getDisplayName());
                                }
                                call.resolve(ret);
                            } catch (GoogleIdTokenParsingException e) {
                                call.reject(
                                    "No se pudo interpretar el token de Google.",
                                    "AUTH_TOKEN_PARSE_ERROR",
                                    e
                                );
                            }
                        } else {
                            call.reject(
                                "Google devolvió una credencial incompatible.",
                                "AUTH_UNEXPECTED_CREDENTIAL"
                            );
                        }
                    }

                    @Override
                    public void onError(@NonNull GetCredentialException e) {
                        if (e instanceof GetCredentialCancellationException) {
                            call.reject("Inicio de sesión con Google cancelado.", "AUTH_CANCELLED", e);
                        } else {
                            String message = e.getMessage() != null
                                ? e.getMessage()
                                : "No se pudo completar el inicio de sesión con Google.";
                            call.reject(message, "AUTH_FAILED", e);
                        }
                    }
                }
            );
        });
    }

    @PluginMethod
    public void signOut(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }

        activity.runOnUiThread(() -> {
            CredentialManager credentialManager = CredentialManager.create(activity);
            ClearCredentialStateRequest request = new ClearCredentialStateRequest();
            credentialManager.clearCredentialStateAsync(
                request,
                null,
                ContextCompat.getMainExecutor(activity),
                new CredentialManagerCallback<Void, ClearCredentialException>() {
                    @Override
                    public void onResult(Void result) {
                        call.resolve();
                    }

                    @Override
                    public void onError(@NonNull ClearCredentialException e) {
                        call.resolve();
                    }
                }
            );
        });
    }
}
